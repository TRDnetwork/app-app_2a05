-- This function should be run once to create the RPC
-- It will be called by Supabase client to perform semantic search

CREATE OR REPLACE FUNCTION match_document_chunks(
  query_embedding VECTOR(1536),
  match_threshold FLOAT,
  match_count INT,
  org_id UUID
)
RETURNS TABLE(
  id UUID,
  document_id UUID,
  chunk_index INT,
  chunk_text TEXT,
  similarity FLOAT
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    dc.id,
    dc.document_id,
    dc.chunk_index,
    dc.chunk_text,
    1 - (dc.chunk_embedding <=> query_embedding) AS similarity
  FROM app_2a05_document_chunks dc
  JOIN app_2a05_documents d ON d.id = dc.document_id
  WHERE d.org_id = org_id
    AND (1 - (dc.chunk_embedding <=> query_embedding)) > match_threshold
  ORDER BY dc.chunk_embedding <=> query_embedding
  LIMIT match_count;
END;
$$;