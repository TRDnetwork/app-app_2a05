import express from 'express';
import { authMiddleware } from '../middleware/authMiddleware';
import { supabaseAdminClient } from '../services/supabaseAdminClient';
import { processDocumentContent } from '../lib/embeddings';
import { auditLogger } from '../services/auditLogger';
import { config } from '../config';
import OpenAI from 'openai';

const router = express.Router();
const openai = new OpenAI({ apiKey: config.openaiApiKey });

/**
 * POST /api/documents/upload
 * Upload and process a document (text or PDF)
 */
router.post('/upload', authMiddleware, async (req, res) => {
  try {
    const { title, content, metadata = {} } = req.body;
    const userId = req.user?.id;
    const orgId = metadata.org_id;

    if (!userId || !orgId) {
      return res.status(400).json({ error: 'Missing user or org context' });
    }

    if (!title || !content) {
      return res.status(400).json({ error: 'Title and content are required' });
    }

    // Verify user has permission (manager or owner)
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('role')
      .eq('id', userId)
      .eq('org_id', orgId)
      .single();

    if (profileError || !['manager', 'owner'].includes(profile?.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    // Process content into chunks and generate embeddings
    const processedChunks = await processDocumentContent(content);

    // Insert document
    const { data: document, error: docError } = await supabaseAdminClient
      .from('app_2a05_documents')
      .insert({
        org_id: orgId,
        title,
        content,
        metadata,
        embedding: processedChunks.length > 0 ? processedChunks[0].chunk_embedding : null,
      })
      .select()
      .single();

    if (docError) throw docError;

    // Insert chunks
    const chunksToInsert = processedChunks.map(chunk => ({
      ...chunk,
      document_id: document.id,
    }));

    if (chunksToInsert.length > 0) {
      const { error: chunkError } = await supabaseAdminClient
        .from('app_2a05_document_chunks')
        .insert(chunksToInsert);

      if (chunkError) throw chunkError;
    }

    auditLogger.log(userId, orgId, 'DOCUMENT_UPLOADED', 'document', document.id, {
      title,
      chunkCount: processedChunks.length,
    });

    return res.status(201).json({
      id: document.id,
      message: 'Document uploaded and processed successfully',
    });
  } catch (error: any) {
    console.error('Error uploading document:', error);
    return res.status(500).json({ error: 'Failed to upload document' });
  }
});

/**
 * POST /api/search
 * Semantic search across documents
 */
router.post('/search', authMiddleware, async (req, res) => {
  try {
    const { query, orgId, limit = 5 } = req.body;
    const userId = req.user?.id;

    if (!query || !orgId || !userId) {
      return res.status(400).json({ error: 'Query, orgId, and auth are required' });
    }

    // Verify user belongs to org
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('id')
      .eq('id', userId)
      .eq('org_id', orgId)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    // Generate embedding for query
    const response = await openai.embeddings.create({
      model: 'text-embedding-3-small',
      input: query,
    });

    const queryEmbedding = Array.from(response.data[0].embedding);

    // Search document chunks
    const { data: chunks, error: chunksError } = await supabaseAdminClient.rpc(
      'match_document_chunks',
      {
        query_embedding: queryEmbedding,
        match_threshold: 0.7,
        match_count: limit,
        org_id: orgId,
      }
    );

    if (chunksError) throw chunksError;

    // Get full documents for the results
    const documentIds = [...new Set(chunks.map(c => c.document_id))];
    const { data: documents, error: docsError } = await supabaseAdminClient
      .from('app_2a05_documents')
      .select('id, title, metadata')
      .in('id', documentIds);

    if (docsError) throw docsError;

    const documentMap = new Map(documents.map(d => [d.id, d]));

    const results = chunks.map(chunk => ({
      document: documentMap.get(chunk.document_id),
      chunk: {
        text: chunk.chunk_text,
        index: chunk.chunk_index,
        similarity: chunk.similarity,
      },
    }));

    auditLogger.log(userId, orgId, 'DOCUMENT_SEARCHED', 'search', null, {
      query,
      resultCount: results.length,
    });

    return res.status(200).json({ results });
  } catch (error: any) {
    console.error('Error searching documents:', error);
    return res.status(500).json({ error: 'Search failed' });
  }
});

/**
 * POST /api/ask
 * RAG endpoint: search → inject context → generate answer
 */
router.post('/ask', authMiddleware, async (req, res) => {
  try {
    const { question, orgId } = req.body;
    const userId = req.user?.id;

    if (!question || !orgId || !userId) {
      return res.status(400).json({ error: 'Question, orgId, and auth are required' });
    }

    // Verify user belongs to org
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('id')
      .eq('id', userId)
      .eq('org_id', orgId)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    // Generate embedding for query
    const response = await openai.embeddings.create({
      model: 'text-embedding-3-small',
      input: question,
    });

    const queryEmbedding = Array.from(response.data[0].embedding);

    // Get relevant chunks
    const { data: chunks, error: chunksError } = await supabaseAdminClient.rpc(
      'match_document_chunks',
      {
        query_embedding: queryEmbedding,
        match_threshold: 0.7,
        match_count: 3,
        org_id: orgId,
      }
    );

    if (chunksError) throw chunksError;

    if (chunks.length === 0) {
      return res.status(200).json({
        answer: "I couldn't find any relevant information to answer your question.",
        sources: [],
      });
    }

    // Build context from chunks
    const context = chunks
      .map(c => c.chunk_text)
      .join('\n\n');

    // Generate answer with GPT
    const chatResponse = await openai.chat.completions.create({
      model: 'gpt-3.5-turbo',
      messages: [
        {
          role: 'system',
          content: `You are a helpful assistant for ShiftPilot, a shift scheduling SaaS for restaurants. 
          Answer the user's question using ONLY the context below. 
          If you cannot answer, say "I don't know based on the available information."
          Be concise and professional.

          Context:
          ${context}`,
        },
        { role: 'user', content: question },
      ],
      temperature: 0.7,
      max_tokens: 500,
    });

    const answer = chatResponse.choices[0]?.message?.content || "I don't know.";

    // Get source documents
    const documentIds = [...new Set(chunks.map(c => c.document_id))];
    const { data: documents, error: docsError } = await supabaseAdminClient
      .from('app_2a05_documents')
      .select('id, title, metadata')
      .in('id', documentIds);

    if (docsError) throw docsError;

    const documentMap = new Map(documents.map(d => [d.id, d]));

    const sources = chunks.map(chunk => ({
      document: documentMap.get(chunk.document_id),
      text: chunk.chunk_text,
      similarity: chunk.similarity,
    }));

    auditLogger.log(userId, orgId, 'DOCUMENT_QUERIED', 'ask', null, {
      question,
      answer,
      sourceCount: sources.length,
    });

    return res.status(200).json({ answer, sources });
  } catch (error: any) {
    console.error('Error processing RAG query:', error);
    return res.status(500).json({ error: 'Query processing failed' });
  }
});

export default router;