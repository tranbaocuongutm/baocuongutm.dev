// Danh mục mô hình Workers AI đã kiểm tra chạy được với định dạng messages chung (09/12/2026).
// ctx: cửa sổ ngữ cảnh (token). Mistral Small (lỗi tham số) và Qwen 3.8 (quá chậm) đã loại.
export type AiModel = { id: string; label: string; ctx: number; vision?: boolean; reasoning?: boolean; note: string };

export const TEXT_MODELS: AiModel[] = [
  { id: "@cf/google/gemma-4-26b-a4b-it", label: "Gemma 4 26B", ctx: 256_000, vision: true, reasoning: true, note: "Mặc định · tiếng Việt tốt, nhanh" },
  { id: "@cf/deepseek-ai/deepseek-v4.1-flash-1017", label: "DeepSeek V4.1 Flash", ctx: 1_048_576, vision: true, reasoning: true, note: "1 triệu token · đọc tài liệu dài, nhìn ảnh" },
  { id: "@cf/zai-org/glm-5.3", label: "GLM-5.3", ctx: 1_048_576, reasoning: true, note: "1 triệu token · suy luận mạnh" },
  { id: "@cf/thinkingmachines/inkling-2-small", label: "Inkling 2 Small", ctx: 1_048_576, vision: true, reasoning: true, note: "1 triệu token · mô tả ảnh chi tiết" },
  { id: "@cf/openai/gpt-oss-120b", label: "GPT-OSS 120B", ctx: 128_000, reasoning: true, note: "Mô hình mở của OpenAI" },
  { id: "@cf/meta/llama-4-scout-17b-16e-instruct", label: "Llama 4 Scout", ctx: 131_000, vision: true, note: "Đa phương thức của Meta" },
  { id: "@cf/zai-org/glm-4.7-flash", label: "GLM-4.7 Flash", ctx: 131_072, reasoning: true, note: "Rất nhanh, nhẹ" },
];
export const VISION_MODELS = TEXT_MODELS.filter((m) => m.vision);
export const ASR_MODELS: AiModel[] = [
  { id: "@cf/openai/whisper-large-v3-turbo", label: "Whisper large-v3 turbo", ctx: 0, note: "Mặc định · tiếng Việt chuẩn, có dấu câu" },
  { id: "@cf/openai/whisper", label: "Whisper", ctx: 0, note: "Bản gọn, dự phòng" },
];
export const DEFAULT_MODEL = TEXT_MODELS[0].id;
export const DEFAULT_VISION = TEXT_MODELS[0].id;
export const DEFAULT_ASR = ASR_MODELS[0].id;
/** Mô hình dùng khi tài liệu dài vượt sức mô hình đang chọn */
export const LONG_MODEL = "@cf/deepseek-ai/deepseek-v4.1-flash-1017";
export const modelInfo = (id: string) => [...TEXT_MODELS, ...ASR_MODELS].find((m) => m.id === id);
