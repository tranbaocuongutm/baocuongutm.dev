// /admin/tg/more — Menu "Thêm": mọi phân hệ còn lại, lọc theo quyền
import { KeyRound } from "lucide-react";
import { can } from "~/lib/perms";
import { useApiAction, useTg } from "~/components/tg/core";
import { SECTIONS } from "~/components/tg/nav";
import { Grid, Group, List, Note, Row, Screen, Tile } from "~/components/tg/ui";

export default function MoreScreen() {
  const { boot, owner } = useTg();
  const role = boot.me.webRole;
  const pw = useApiAction("pwLink", { ok: "Đã gửi link vào chat với bot. Đóng app để mở link." });
  const list = SECTIONS.filter((s) => (s.perm === null ? true : role ? can(role, s.perm) : false));
  const groups = [...new Set(list.map((s) => s.group))];
  return (
    <Screen title="Thêm">
      {!role && (
        <>
          <Note>Telegram của bạn chưa gắn với tài khoản web nên chỉ dùng được Bot &amp; AI. Đặt mật khẩu web để mở khoá hết.</Note>
          {owner && (
            <List className="mb-5">
              <Row icon={KeyRound} title={pw.isPending ? "Đang gửi…" : "Đặt mật khẩu web qua Telegram"} sub="Bot gửi link dùng 1 lần, hết hạn sau 15 phút" onClick={() => !pw.isPending && pw.mutate({})} />
            </List>
          )}
        </>
      )}
      {groups.map((g) => (
        <Group key={g} title={g}>
          <Grid>{list.filter((s) => s.group === g).map((s) => <Tile key={s.path} icon={s.icon} title={s.label} sub={s.hint} to={`/admin/tg/${s.path}`} />)}</Grid>
        </Group>
      ))}
    </Screen>
  );
}
