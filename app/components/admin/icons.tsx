// Toàn bộ icon trong CMS lấy từ Lucide (lucide-react, nhập từng icon để tree-shake).
// Dùng <Icon name="..."> với tên ngắn bên dưới, hoặc nhập thẳng icon Lucide khi cần.
import {
  House, FileText, Newspaper, GalleryVerticalEnd, Image, Images, Users, Palette, Puzzle, LibraryBig, UserCog,
  Settings, History, LayoutDashboard, User, Heading, Pilcrow, RectangleHorizontal, LayoutGrid, CircleHelp,
  ListTree, MoveVertical, Mail, SquarePlay, Plus, Minus, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Copy, Trash2,
  Undo2, Redo2, Eye, Link, Check, Star, ExternalLink, LogOut, Menu, ChevronRight, ChevronLeft, ChevronDown,
  Sparkles, X, TriangleAlert, Search, Inbox, Send, Moon, Sun, SunMoon, CircleCheck, Bot, FlaskConical,
  type LucideIcon,
} from "lucide-react";

export const ICONS: Record<string, LucideIcon> = {
  // điều hướng quản trị
  home: House, pages: FileText, posts: Newspaper, poster: GalleryVerticalEnd, media: Image, images: Images,
  crm: Users, theme: Palette, ext: Puzzle, library: LibraryBig, users: UserCog, settings: Settings,
  audit: History, dashboard: LayoutDashboard, user: User, mail: Mail, inbox: Inbox,
  science: FlaskConical,
  // khối trang
  heading: Heading, text: Pilcrow, image: Image, button: RectangleHorizontal, grid: LayoutGrid, help: CircleHelp,
  tree: ListTree, spacer: MoveVertical, play: SquarePlay, sparkle: Sparkles,
  // thao tác
  plus: Plus, minus: Minus, up: ArrowUp, down: ArrowDown, back: ArrowLeft, next: ArrowRight, copy: Copy, trash: Trash2,
  undo: Undo2, redo: Redo2, eye: Eye, link: Link, check: Check, checkCircle: CircleCheck, star: Star, history: History,
  external: ExternalLink, logout: LogOut, menu: Menu, close: X, chevron: ChevronRight, chevronLeft: ChevronLeft,
  chevronDown: ChevronDown, alert: TriangleAlert, search: Search, send: Send, ai: Sparkles, bot: Bot,
  moon: Moon, sun: Sun, system: SunMoon,
};

export function Icon({ name, size = 18, className = "", strokeWidth = 1.75 }: { name: string; size?: number; className?: string; strokeWidth?: number }) {
  const C = ICONS[name] ?? FileText;
  return <C size={size} strokeWidth={strokeWidth} className={`shrink-0 ${className}`} aria-hidden />;
}
