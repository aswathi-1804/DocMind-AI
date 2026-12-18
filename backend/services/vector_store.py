from typing import Any, Dict, List, Optional
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams
from backend.config import get_settings
from backend.database.chroma_client import get_chroma_collection
from backend.models.domain import DocumentChunk


class VectorStoreService:
    def __init__(self):
        self.settings = get_settings()

    def _qdrant(self) -> Optional[QdrantClient]:
        if self.settings.vector_backend == "qdrant" and self.settings.qdrant_url:
            return QdrantClient(url=self.settings.qdrant_url, api_key=self.settings.qdrant_api_key or None)
        return None

    def upsert_chunks(self, chunks: List[DocumentChunk], vectors: List[List[float]]) -> int:
        if not chunks:
            return 0
        qdrant = self._qdrant()
        if qdrant:
            dim = len(vectors[0])
            collections = [c.name for c in qdrant.get_collections().collections]
            if self.settings.qdrant_collection not in collections:
                qdrant.create_collection(
                    collection_name=self.settings.qdrant_collection,
                    vectors_config=VectorParams(size=dim, distance=Distance.COSINE),
                )
            points = [
                PointStruct(id=abs(hash(c.chunk_id)), vector=v, payload={**c.metadata, "chunk_id": c.chunk_id, "text": c.text})
                for c, v in zip(chunks, vectors)
            ]
            qdrant.upsert(collection_name=self.settings.qdrant_collection, points=points)
            return len(points)

        collection = get_chroma_collection()
        collection.upsert(
            ids=[c.chunk_id for c in chunks],
            embeddings=vectors,
            documents=[c.text for c in chunks],
            metadatas=[c.metadata for c in chunks],
        )
        return len(chunks)

    def query(
        self,
        query_vector: List[float],
        top_k: int = 5,
        document_ids: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        collection = get_chroma_collection()
        where = {"document_id": {"$in": document_ids}} if document_ids else None
        res = collection.query(query_embeddings=[query_vector], n_results=top_k, where=where)
        docs = (res.get("documents") or [[]])[0]
        metas = (res.get("metadatas") or [[]])[0]
        dists = (res.get("distances") or [[]])[0]
        ids = (res.get("ids") or [[]])[0]
        return [
            {
                "chunk_id": cid,
                "text": txt,
                "metadata": meta,
                "similarity": max(0.0, 1.0 - float(dist)),
            }
            for cid, txt, meta, dist in zip(ids, docs, metas, dists)
        ]

    def delete_document(self, document_id: str) -> None:
        collection = get_chroma_collection()
        collection.delete(where={"document_id": document_id})
