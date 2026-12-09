// Đường dẫn không có trong app → về Tổng quan
import { Navigate } from "react-router";
export default function Missing() { return <Navigate to="/admin/tg" replace />; }
