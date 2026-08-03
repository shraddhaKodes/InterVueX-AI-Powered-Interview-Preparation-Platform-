import mongoose from "mongoose";

const knowledgeChunkSchema = new mongoose.Schema(
  {
    sourceType: {
      type: String,
      required: true,
      enum: ["resume", "interview", "analytics"],
    },
    sourceId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    chunkIndex: {
      type: Number,
      required: true,
    },
    text: {
      type: String,
      required: true,
    },
    embedding: {
      type: [Number],
      required: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
  },
);

export const KnowledgeChunk = mongoose.model(
  "KnowledgeChunk",
  knowledgeChunkSchema,
  "knowledge_chunks",
);
