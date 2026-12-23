// Đặt trong QueryClientProvider: nút gửi lệnh bằng React Query (AI, ảnh, app Telegram). Tách tệp để trang công khai không tải React Query.
import { useIsMutating } from "@tanstack/react-query";
import { useMark } from "./Pending";
export function PendingMutations() { useMark(useIsMutating() > 0); return null; }
