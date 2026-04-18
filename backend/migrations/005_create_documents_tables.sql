-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Main documents table
CREATE TABLE IF NOT EXISTS app_2a05_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id UUID NOT NULL REFERENCES app_2a05_organizations(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  embedding VECTOR(1536),
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- RLS: Users can access documents in their org
ALTER TABLE app_2a05_documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own org documents"
  ON app_2a05_documents FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM app_2a05_profiles
      WHERE app_2a05_profiles.org_id = app_2a05_documents.org_id
      AND app_2a05_profiles.id = auth.uid()
    )
  );

CREATE POLICY "Managers and owners can insert documents"
  ON app_2a05_documents FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM app_2a05_profiles
      WHERE app_2a05_profiles.org_id = app_2a05_documents.org_id
      AND app_2a05_profiles.id = auth.uid()
      AND app_2a05_profiles.role IN ('manager', 'owner')
    )
  );

CREATE POLICY "Managers and owners can update documents"
  ON app_2a05_documents FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM app_2a05_profiles
      WHERE app_2a05_profiles.org_id = app_2a05_documents.org_id
      AND app_2a05_profiles.id = auth.uid()
      AND app_2a05_profiles.role IN ('manager', 'owner')
    )
  );

CREATE POLICY "Managers and owners can delete documents"
  ON app_2a05_documents FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM app_2a05_profiles
      WHERE app_2a05_profiles.org_id = app_2a05_documents.org_id
      AND app_2a05_profiles.id = auth.uid()
      AND app_2a05_profiles.role IN ('manager', 'owner')
    )
  );

-- Table for document chunks (for large documents)
CREATE TABLE IF NOT EXISTS app_2a05_document_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES app_2a05_documents(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  chunk_text TEXT NOT NULL,
  chunk_embedding VECTOR(1536),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(document_id, chunk_index)
);

-- RLS: Same as parent document
ALTER TABLE app_2a05_document_chunks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can read own org document chunks"
  ON app_2a05_document_chunks FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM app_2a05_documents d
      JOIN app_2a05_profiles p ON p.org_id = d.org_id
      WHERE d.id = app_2a05_document_chunks.document_id
      AND p.id = auth.uid()
    )
  );

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_app_2a05_documents_org_id ON app_2a05_documents(org_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_documents_created_at ON app_2a05_documents(created_at);
CREATE INDEX IF NOT EXISTS idx_app_2a05_document_chunks_document_id ON app_2a05_document_chunks(document_id);

-- HNSW index for vector similarity search
CREATE INDEX IF NOT EXISTS idx_app_2a05_documents_embedding ON app_2a05_documents 
USING hnsw (embedding vector_cosine_ops) 
WITH (m = 16, ef_construction = 64);

CREATE INDEX IF NOT EXISTS idx_app_2a05_document_chunks_embedding ON app_2a05_document_chunks 
USING hnsw (chunk_embedding vector_cosine_ops) 
WITH (m = 16, ef_construction = 64);

-- Trigger to update updated_at
CREATE TRIGGER update_app_2a05_documents_updated_at
  BEFORE UPDATE ON app_2a05_documents
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_app_2a05_document_chunks_updated_at
  BEFORE UPDATE ON app_2a05_document_chunks
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();