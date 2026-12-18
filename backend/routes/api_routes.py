import uuid
from typing import Dict, List
from fastapi import APIRouter, File, HTTPException, UploadFile
from backend.schemas.rag_schemas import ChatRequest, EmbedRequest, EvaluationRequest, ProcessRequest, SearchRequest
from backend.services.chunking import chunk_pages
from backend.services.document_loader import compute_sha256, extract_docx, extract_pdf, extract_txt, validate_extension
from backend.services.embeddings import embed_texts
from backend.services.rag_pipeline import run_rag_query
from backend.services.retriever import retrieve_relevant_chunks
from backend.services.text_cleaner import clean_pages
from backend.services.vector_store import VectorStoreService

router = APIRouter()
DOCUMENTS_DB: Dict[str, Dict] = {}
CHUNKS_DB: Dict[str, List] = {}


@router.get("/health")
def health():
    return {"status": "ok", "documents": len(DOCUMENTS_DB)}


@router.post("/documents/upload")
async def upload_document(file: UploadFile = File(...)):
    data = await file.read()
    ext = validate_extension(file.filename or "doc.txt")
    file_hash = compute_sha256(data)
    doc_id = f"doc_{uuid.uuid4().hex[:10]}"
    if ext == ".pdf":
        pages, is_empty = extract_pdf(data)
    elif ext == ".docx":
        pages, is_empty = extract_docx(data)
    else:
        pages, is_empty = extract_txt(data)
    if is_empty:
        raise HTTPException(status_code=400, detail="Document contains no extractable text.")
    cleaned = clean_pages(pages)
    DOCUMENTS_DB[doc_id] = {"id": doc_id, "name": file.filename, "hash": file_hash, "pages": cleaned}
    return {"document_id": doc_id, "name": file.filename, "pages": len(cleaned)}


@router.get("/documents")
def list_documents():
    return {"documents": list(DOCUMENTS_DB.values())}


@router.get("/documents/{document_id}")
def get_document(document_id: str):
    if document_id not in DOCUMENTS_DB:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"document": DOCUMENTS_DB[document_id]}


@router.delete("/documents/{document_id}")
def delete_document(document_id: str):
    DOCUMENTS_DB.pop(document_id, None)
    CHUNKS_DB.pop(document_id, None)
    VectorStoreService().delete_document(document_id)
    return {"deleted": True}


@router.post("/documents/{document_id}/process")
def process_document(document_id: str, body: ProcessRequest):
    doc = DOCUMENTS_DB.get(document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    chunks = chunk_pages(
        document_id,
        doc["name"],
        doc["pages"],
        strategy=body.strategy,
        chunk_size=body.chunk_size,
        chunk_overlap=body.chunk_overlap,
        min_chunk_size=body.min_chunk_size,
    )
    CHUNKS_DB[document_id] = chunks
    vectors = embed_texts([c.text for c in chunks])
    VectorStoreService().upsert_chunks(chunks, vectors)
    return {"document_id": document_id, "chunk_count": len(chunks)}


@router.post("/documents/{document_id}/reindex")
def reindex_document(document_id: str):
    chunks = CHUNKS_DB.get(document_id, [])
    vectors = embed_texts([c.text for c in chunks])
    count = VectorStoreService().upsert_chunks(chunks, vectors)
    return {"document_id": document_id, "vectors_indexed": count}


@router.get("/chunks/{document_id}")
def get_chunks(document_id: str):
    return {"chunks": CHUNKS_DB.get(document_id, [])}


@router.post("/embeddings/generate")
def generate_embeddings_endpoint(body: EmbedRequest):
    vectors = embed_texts(body.texts, model=body.model)
    return {"model": body.model, "dimensions": len(vectors[0]) if vectors else 0, "count": len(vectors)}


@router.post("/search")
def search_endpoint(body: SearchRequest):
    results = retrieve_relevant_chunks(
        query=body.query,
        top_k=body.top_k,
        similarity_threshold=body.similarity_threshold,
        document_ids=body.document_ids,
    )
    return {"results": results}


@router.post("/chat")
def chat_endpoint(body: ChatRequest):
    return run_rag_query(
        query=body.query,
        top_k=body.top_k,
        similarity_threshold=body.similarity_threshold,
        document_ids=body.document_ids,
        mode=body.mode,
    )


@router.get("/conversations")
def list_conversations():
    return {"conversations": []}


@router.post("/evaluation/run")
def run_evaluation_endpoint(body: EvaluationRequest):
    return {"name": body.name, "top_k": body.top_k, "status": "completed"}


@router.get("/analytics")
def analytics_endpoint():
    return {"total_documents": len(DOCUMENTS_DB), "total_chunks": sum(len(v) for v in CHUNKS_DB.values())}
