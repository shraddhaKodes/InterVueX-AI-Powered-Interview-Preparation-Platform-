import { pipeline } from "@xenova/transformers";
import { KnowledgeChunk } from "../models/KnowledgeChunk.js";
import { chunkText } from "../utils/textChunker.js";

const EMBEDDING_MODEL = "Xenova/all-MiniLM-L6-v2";
let embeddingPipeline = null;
let embeddingLoader = null;

const initEmbeddingModel = async () => {
  if (embeddingPipeline) {
    return embeddingPipeline;
  }

  if (!embeddingLoader) {
    console.info("[RAG] Loading embedding model:", EMBEDDING_MODEL);
    embeddingLoader = pipeline("feature-extraction", EMBEDDING_MODEL, {
      progress_callback: () => {},
    });
  }

  embeddingPipeline = await embeddingLoader;
  console.info("[RAG] Embedding model loaded");
  return embeddingPipeline;
};

const flattenEmbedding = (embeddingOutput) => {
  if (!embeddingOutput) {
    return [];
  }

  let values = embeddingOutput;

  if (typeof embeddingOutput.tolist === "function") {
    values = embeddingOutput.tolist();
  } else if (embeddingOutput.data !== undefined) {
    try {
      values = Array.from(embeddingOutput.data);
    } catch {
      values = Object.values(embeddingOutput.data || {});
    }
  }

  if (!Array.isArray(values)) {
    return [];
  }

  const flat = values.flat(Infinity).map((value) => Number(value));
  return flat.filter((value) => Number.isFinite(value));
};

export const createEmbedding = async (text) => {
  if (!text || typeof text !== "string") {
    throw new Error("Text is required to create embedding");
  }

  const start = Date.now();
  const model = await initEmbeddingModel();

  const rawEmbedding = await model(text, {
    pooling: "mean",
    normalize: true,
  });

  const embedding = flattenEmbedding(rawEmbedding);
  const elapsed = Date.now() - start;

  console.info(
    `[RAG] Generated embedding for text (${embedding.length} dims) in ${elapsed}ms`,
  );

  return embedding;
};

export const storeChunks = async ({ sourceType, sourceId, text, metadata }) => {
  const chunks = chunkText(text);

  if (chunks.length === 0) {
    console.warn("[RAG] No chunks generated for storage");
    return [];
  }

  const start = Date.now();

  const chunkDocuments = await Promise.all(
    chunks.map(async (chunkTextValue, index) => {
      const embedding = await createEmbedding(chunkTextValue);

      if (!Array.isArray(embedding) || embedding.length === 0) {
        console.warn(
          `[RAG] Chunk ${index} produced an empty embedding and will still be stored. sourceType=${sourceType} sourceId=${sourceId}`,
        );
      }

      if (embedding.length !== 384) {
        console.warn(
          `[RAG] Chunk ${index} embedding length is ${embedding.length} instead of 384. sourceType=${sourceType} sourceId=${sourceId}`,
        );
      }

      return {
        sourceType,
        sourceId,
        chunkIndex: index,
        text: chunkTextValue,
        embedding,
        metadata: {
          ...metadata,
          createdAt: new Date(),
        },
      };
    }),
  );

  console.info(
    `[RAG] Prepared ${chunkDocuments.length} chunk documents for sourceType=${sourceType} sourceId=${sourceId}`,
  );
  chunkDocuments.forEach((doc, index) => {
    console.debug(
      `[RAG] Chunk ${index}: embeddingLength=${doc.embedding.length}, textLength=${doc.text.length}`,
    );
  });

  const inserted = await KnowledgeChunk.insertMany(chunkDocuments);
  const elapsed = Date.now() - start;

  console.info(
    `[RAG] Stored ${inserted.length} chunks for sourceType=${sourceType} sourceId=${sourceId} in ${elapsed}ms`,
  );

  return inserted;
};

export const retrieveRelevantContext = async ({
  query,
  topK = 5,
  returnRaw = false,
}) => {
  if (!query || typeof query !== "string" || !query.trim()) {
    console.info("[RAG] Empty retrieval query provided");
    return returnRaw ? { context: "", chunks: [] } : "";
  }

  try {
    const queryEmbedding = await createEmbedding(query);
    console.info(
      `[RAG] Query embedding generated with ${queryEmbedding.length} dimensions`,
    );

    if (queryEmbedding.length !== 384) {
      console.warn(
        `[RAG] Query embedding length mismatch: expected 384, got ${queryEmbedding.length}`,
      );
    }

    const searchStart = Date.now();

    const results = await KnowledgeChunk.aggregate([
      {
        $vectorSearch: {
          index: "knowledge_vector_index",
          path: "embedding",
          queryVector: queryEmbedding,
          numCandidates: Math.max(topK * 10, 50),
          limit: topK,
        },
      },
      {
        $project: {
          sourceType: 1,
          sourceId: 1,
          chunkIndex: 1,
          text: 1,
          metadata: 1,
          score: { $meta: "vectorSearchScore" },
        },
      },
    ]);

    const elapsed = Date.now() - searchStart;
    console.info(
      `[RAG] Retrieval executed in ${elapsed}ms using index=knowledge_vector_index`,
    );

    const chunks = Array.isArray(results)
      ? results.map((item, index) => ({
          id: index + 1,
          sourceType: item.sourceType,
          sourceId: item.sourceId,
          chunkIndex: item.chunkIndex,
          text: item.text,
          metadata: item.metadata,
          score: item.score,
        }))
      : [];

    console.info(`[RAG] Retrieved ${chunks.length} chunks`);
    chunks.forEach((chunk) => {
      console.info(
        `[RAG] Chunk ${chunk.id}: sourceType=${chunk.sourceType} sourceId=${chunk.sourceId} chunkIndex=${chunk.chunkIndex} score=${chunk.score}`,
      );
    });

    const context = chunks
      .map((item) => {
        return `Chunk ${item.id} | sourceType: ${item.sourceType} | sourceId: ${item.sourceId}
${item.text}`;
      })
      .join("\n\n");

    return returnRaw
      ? {
          context,
          chunks,
          queryEmbeddingLength: queryEmbedding.length,
          elapsed,
        }
      : context;
  } catch (error) {
    console.error("[RAG] Retrieval failed:", error);
    return returnRaw ? { context: "", chunks: [] } : "";
  }
};
