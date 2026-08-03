export const chunkText = (text, chunkSize = 400, overlap = 50) => {
  if (!text || typeof text !== "string") {
    return [];
  }

  const words = text.replace(/\s+/g, " ").trim().split(" ");

  if (words.length === 0) {
    return [];
  }

  const chunks = [];
  let start = 0;

  while (start < words.length) {
    const end = Math.min(start + chunkSize, words.length);
    const chunk = words.slice(start, end).join(" ");
    chunks.push(chunk);

    if (end === words.length) {
      break;
    }

    start = Math.max(0, end - overlap);
  }

  console.info("[RAG] Created", chunks.length, "chunks from text");
  return chunks;
};
