import OpenAI from 'openai';
import { config } from '../config';

const openai = new OpenAI({
  apiKey: config.openaiApiKey,
});

/**
 * Split text into chunks of maxTokens, with overlap
 */
export function chunkText(text: string, maxTokens = 500, overlap = 50): string[] {
  const words = text.split(/\s+/);
  const chunks: string[] = [];
  let i = 0;

  while (i < words.length) {
    const chunk = words.slice(i, i + maxTokens).join(' ');
    chunks.push(chunk);
    i += maxTokens - overlap;
  }

  return chunks;
}

/**
 * Generate embeddings for text chunks
 */
export async function generateEmbeddings(chunks: string[]): Promise<number[][]> {
  const response = await openai.embeddings.create({
    model: 'text-embedding-3-small',
    input: chunks,
  });

  return response.data.map(item => Array.from(item.embedding));
}

/**
 * Process document: chunk and generate embeddings
 */
export async function processDocumentContent(content: string) {
  const chunks = chunkText(content);
  const embeddings = await generateEmbeddings(chunks);

  return chunks.map((chunk, index) => ({
    chunk_text: chunk,
    chunk_embedding: embeddings[index],
    chunk_index: index,
  }));
}