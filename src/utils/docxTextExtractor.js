/**
 * Trình trích xuất văn bản nhẹ cho tệp .docx / .txt ngay trên trình duyệt
 * mà không cần cài thêm thư viện ngoài (dùng DecompressionStream chuẩn Web).
 */

function decodeXmlEntities(str) {
  return String(str || "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

function xmlToParagraphLines(xml) {
  const paragraphs = String(xml || "").split(/<\/w:p>/i);
  const lines = [];
  for (const para of paragraphs) {
    if (!para.includes("<w:t") && !para.includes("<w:tab") && !para.includes("<w:br")) {
      continue;
    }
    const normalized = para
      .replace(/<w:tab\b[^>]*\/>/gi, " ")
      .replace(/<w:br\b[^>]*\/>/gi, "\n");
    const runs = [];
    const textRegex = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|\n/gi;
    let match;
    while ((match = textRegex.exec(normalized)) !== null) {
      if (match[0] === "\n") {
        runs.push("\n");
      } else {
        runs.push(decodeXmlEntities(match[1]));
      }
    }
    const joined = runs.join("");
    for (const subLine of joined.split(/\n/)) {
      const trimmed = subLine.replace(/\s+/g, " ").trim();
      if (trimmed) lines.push(trimmed);
    }
  }
  return lines.join("\n");
}

async function inflateRawBytes(bytes) {
  if (typeof DecompressionStream === "undefined") {
    return null;
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  const ab = await new Response(stream).arrayBuffer();
  return new Uint8Array(ab);
}

async function readZipEntryText(arrayBuffer, targetName) {
  const view = new DataView(arrayBuffer);
  const bytes = new Uint8Array(arrayBuffer);
  const decoder = new TextDecoder("utf-8");

  // Tìm End of Central Directory (EOCD) từ cuối tệp
  let eocdOffset = -1;
  const searchStart = Math.max(0, bytes.length - 65558);
  for (let i = bytes.length - 22; i >= searchStart; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return "";

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let offset = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < totalEntries && offset + 46 <= bytes.length; i += 1) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);
    const entryName = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    offset += 46 + nameLen + extraLen + commentLen;

    if (entryName.toLowerCase() !== targetName.toLowerCase()) continue;
    if (localHeaderOffset + 30 > bytes.length) return "";
    if (view.getUint32(localHeaderOffset, true) !== 0x04034b50) return "";
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compData = bytes.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      return decoder.decode(compData);
    }
    if (method === 8) {
      const inflated = await inflateRawBytes(compData);
      if (!inflated) return "";
      return decoder.decode(inflated);
    }
    return "";
  }
  return "";
}

/**
 * Trích xuất văn bản thuần từ Blob/File (.docx hoặc .txt).
 * Trả về chuỗi rỗng nếu định dạng không hỗ trợ hoặc tệp lỗi.
 * @param {Blob | File | null | undefined} blob
 * @param {string} [fileName]
 * @returns {Promise<string>}
 */
export async function extractTextFromDocumentBlob(blob, fileName = "") {
  if (!blob || typeof blob.arrayBuffer !== "function") return "";
  const lower = String(fileName || blob.name || "").toLowerCase();
  try {
    if (lower.endsWith(".txt") || blob.type === "text/plain") {
      return typeof blob.text === "function" ? await blob.text() : "";
    }
    if (
      lower.endsWith(".docx") ||
      blob.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      const buf = await blob.arrayBuffer();
      const xml = await readZipEntryText(buf, "word/document.xml");
      if (!xml) return "";
      return xmlToParagraphLines(xml);
    }
  } catch {
    return "";
  }
  return "";
}
