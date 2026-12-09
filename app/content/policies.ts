// Các trang chính sách (vi + en). Nội dung markdown; ngày hiệu lực 09/12/2026.
export type PolicyDoc = { title: string; summary: string; body: string };
export type Policy = { vi: PolicyDoc; en: PolicyDoc; updated: string };

const CONTACT_VI = "Mọi yêu cầu xin gửi về **hello@baocuongutm.dev**. Mình phản hồi trong 72 giờ.";
const CONTACT_EN = "Send any request to **hello@baocuongutm.dev**. I reply within 72 hours.";

export const POLICIES: Record<string, Policy> = {
  "quyen-rieng-tu": {
    updated: "2026-12-09",
    vi: {
      title: "Chính sách quyền riêng tư",
      summary: "Mình thu thập gì, dùng để làm gì, lưu bao lâu và bạn có những quyền nào với dữ liệu của mình.",
      body: `## Tóm tắt nhanh

- Website baocuongutm.dev do **Trần Bảo Cường** (cá nhân) vận hành.
- Mình chỉ thu thập thứ cần thiết: thông tin bạn tự điền ở form liên hệ, đăng ký bản tin và email bạn gửi đến.
- Không bán dữ liệu, không dùng cookie quảng cáo hay theo dõi cá nhân.
- Bạn có thể xem, sửa, xoá dữ liệu hoặc rút lại đồng ý bất cứ lúc nào qua hello@baocuongutm.dev.
- Có hiệu lực từ 09/12/2026.

## Ai chịu trách nhiệm

Trần Bảo Cường (cá nhân), chủ website baocuongutm.dev. Liên hệ: hello@baocuongutm.dev.

## Dữ liệu mình thu thập

- **Form liên hệ:** tên, email hoặc số điện thoại, nội dung lời nhắn, chủ đề, ngôn ngữ. Dữ liệu được lưu vào hệ thống quản lý liên hệ (CRM) của mình.
- **Đăng ký bản tin:** email, tên (tuỳ chọn), chủ đề bạn chọn, ngôn ngữ, trang bạn đăng ký, câu đồng ý đã hiển thị lúc đó, mã băm của IP (mình **không** lưu IP thô), thời điểm đăng ký/xác nhận/huỷ và nhật ký các thư đã gửi. Chi tiết xem [Chính sách bản tin & email](/chinh-sach/ban-tin-email).
- **Thư gửi đến hello@baocuongutm.dev:** nội dung thư và địa chỉ người gửi.
- **Thống kê truy cập:** Cloudflare Web Analytics, không dùng cookie và không theo dõi cá nhân.
- **Tài khoản quản trị:** chỉ dành cho người quản trị site, không áp dụng với khách truy cập.

## Mình dùng dữ liệu để làm gì

- Trả lời lời nhắn và trao đổi công việc với bạn.
- Gửi bản tin khi bạn đã đăng ký và xác nhận.
- Hiểu trang nào được đọc nhiều để cải thiện nội dung.
- Giữ cho website an toàn, chống thư rác.

## Bên xử lý dữ liệu

- **Cloudflare:** lưu trữ, máy chủ, cơ sở dữ liệu D1, lưu tệp R2, gửi/nhận email giao dịch và Workers AI. Nội dung có thể được AI xử lý để tóm tắt hoặc soạn nháp trả lời trong khu quản trị.
- **Telegram:** mình nhận thông báo có tên, thông tin liên hệ và nội dung lời nhắn của bạn.
- **Resend:** dịch vụ gửi thư bản tin, khi tính năng này được bật.

## Lưu giữ bao lâu

- Dữ liệu liên hệ: giữ đến khi bạn yêu cầu xoá.
- Bản tin: đến khi bạn huỷ đăng ký. Sau khi huỷ, mình chỉ giữ email và thời điểm huỷ để không gửi lại cho bạn.

## Quyền của bạn

Bạn có quyền được biết, truy cập, sửa, xoá dữ liệu, rút lại đồng ý, phản đối việc xử lý và khiếu nại, theo pháp luật Việt Nam về bảo vệ dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP và Luật Bảo vệ dữ liệu cá nhân 2025) và quy định chống thư rác (Nghị định 91/2020/NĐ-CP).

${CONTACT_VI}

## Nội dung do AI hỗ trợ

Bài viết trên site có thể được AI hỗ trợ soạn và luôn được tác giả duyệt trước khi đăng. Bản tiếng Anh được AI dịch.

## Thay đổi chính sách

Khi có thay đổi, mình cập nhật trang này cùng ngày cập nhật ở đầu trang.
`,
    },
    en: {
      title: "Privacy Policy",
      summary: "What I collect, why, how long I keep it, and the rights you have over your data.",
      body: `## Quick summary

- baocuongutm.dev is run by **Trần Bảo Cường** (an individual).
- I only collect what is needed: what you type into the contact form, newsletter signup, and emails you send me.
- I don't sell data and don't use advertising or personal tracking cookies.
- You can view, correct or delete your data, or withdraw consent, any time at hello@baocuongutm.dev.
- Effective 09/12/2026 (9 December 2026).

## Who is responsible

Trần Bảo Cường (individual), owner of baocuongutm.dev. Contact: hello@baocuongutm.dev.

## Data I collect

- **Contact form:** name, email or phone number, message, topic, language. Stored in my CRM.
- **Newsletter signup:** email, name (optional), topics you choose, language, the page you signed up on, the consent text shown to you, a hash of your IP (I do **not** store the raw IP), signup/confirmation/unsubscribe times and a log of emails sent. See the [Newsletter & Email Policy](/en/chinh-sach/ban-tin-email).
- **Emails sent to hello@baocuongutm.dev:** the message and sender address.
- **Traffic statistics:** Cloudflare Web Analytics, cookie-free, no personal tracking.
- **Admin accounts:** for the site administrator only, not for visitors.

## How I use it

- Reply to your messages and discuss work with you.
- Send the newsletter once you have signed up and confirmed.
- See which pages are read to improve content.
- Keep the site secure and fight spam.

## Processors

- **Cloudflare:** hosting, servers, D1 database, R2 file storage, transactional email and Workers AI. Content may be processed by AI to summarize or draft replies in the admin area.
- **Telegram:** I receive notifications containing your name, contact details and message.
- **Resend:** newsletter delivery service, when enabled.

## Retention

- Contact data: kept until you ask for deletion.
- Newsletter: until you unsubscribe. After that I keep only your email and unsubscribe time so I don't email you again.

## Your rights

You have the right to be informed, access, correct and delete your data, withdraw consent, object to processing and complain, under Vietnamese data protection law (Decree 13/2023/ND-CP and the 2025 Law on Personal Data Protection) and anti-spam rules (Decree 91/2020/ND-CP).

${CONTACT_EN}

## AI-assisted content

Articles may be drafted with AI help and are always reviewed by the author. English versions are translated by AI.

## Changes

If this policy changes, I update this page and the date at the top.
`,
    },
  },

  "dieu-khoan": {
    updated: "2026-12-09",
    vi: {
      title: "Điều khoản sử dụng",
      summary: "Quy tắc đơn giản khi bạn đọc nội dung và sử dụng website baocuongutm.dev.",
      body: `## Tóm tắt nhanh

- Website do **Trần Bảo Cường** (cá nhân) vận hành, nội dung để tham khảo.
- Bài viết có thể được AI hỗ trợ soạn, luôn được tác giả duyệt; bản tiếng Anh do AI dịch.
- Vui lòng không spam, không tấn công hay lạm dụng website.
- Có hiệu lực từ 09/12/2026.

## Về website

baocuongutm.dev là website cá nhân của Trần Bảo Cường, chia sẻ về vận hành quán cà phê/F&B, làm game, pixel art và các dự án liên quan. Liên hệ: hello@baocuongutm.dev.

## Nội dung chỉ mang tính tham khảo

Mình cố gắng viết chính xác, nhưng nội dung không phải tư vấn chuyên môn về pháp lý, tài chính hay kinh doanh. Hãy cân nhắc hoàn cảnh của bạn trước khi áp dụng.

## Nội dung có AI tham gia

Bài viết có thể được AI hỗ trợ soạn và luôn được tác giả duyệt. Bản tiếng Anh được AI dịch nên có thể chưa hoàn hảo; nếu khác nhau, bản tiếng Việt là bản gốc.

## Bản quyền

Nội dung và hình ảnh trên site thuộc về tác giả, trừ khi có ghi chú khác. Bạn có thể trích dẫn ngắn kèm liên kết về bài gốc. Muốn đăng lại toàn bộ, vui lòng xin phép qua email.

## Khi bạn gửi thông tin cho mình

Hãy cung cấp thông tin đúng và của chính bạn. Không gửi nội dung vi phạm pháp luật, xúc phạm hay phần mềm độc hại. Cách mình xử lý dữ liệu xem ở [Chính sách quyền riêng tư](/chinh-sach/quyen-rieng-tu).

## Những điều không được làm

- Gửi thư rác hoặc dùng form để quảng cáo.
- Dò quét lỗ hổng, tấn công hoặc làm quá tải website.
- Truy cập khu quản trị khi không được phép.

## Liên kết ngoài

Website có thể dẫn tới trang của bên khác. Mình không kiểm soát và không chịu trách nhiệm về nội dung của các trang đó.

## Giới hạn trách nhiệm

Website được cung cấp "như hiện có". Mình không đảm bảo website luôn hoạt động liên tục, và không chịu trách nhiệm về thiệt hại gián tiếp phát sinh từ việc sử dụng nội dung, trong phạm vi pháp luật cho phép.

## Thay đổi và luật áp dụng

Mình có thể cập nhật điều khoản và ghi rõ ngày ở đầu trang. Điều khoản này theo pháp luật Việt Nam.

${CONTACT_VI}
`,
    },
    en: {
      title: "Terms of Use",
      summary: "Simple rules for reading content and using baocuongutm.dev.",
      body: `## Quick summary

- The site is run by **Trần Bảo Cường** (an individual); content is for reference.
- Articles may be drafted with AI help and are always reviewed by the author; English versions are AI-translated.
- Please don't spam, attack or abuse the site.
- Effective 09/12/2026 (9 December 2026).

## About the site

baocuongutm.dev is the personal website of Trần Bảo Cường, sharing about running cafés/F&B, making games, pixel art and related projects. Contact: hello@baocuongutm.dev.

## Content is for reference only

I try to be accurate, but nothing here is legal, financial or business advice. Consider your own situation before acting.

## AI involvement

Articles may be drafted with AI help and are always reviewed by the author. English versions are translated by AI and may be imperfect; if they differ, the Vietnamese version is the original.

## Copyright

Content and images belong to the author unless noted otherwise. You may quote briefly with a link to the original. To republish in full, please ask by email.

## When you send me information

Provide accurate information that is your own. Don't send unlawful or abusive content or malware. See how I handle data in the [Privacy Policy](/en/chinh-sach/quyen-rieng-tu).

## What not to do

- Send spam or use the forms to advertise.
- Scan for vulnerabilities, attack or overload the site.
- Access the admin area without permission.

## External links

The site may link to third-party sites. I don't control them and am not responsible for their content.

## Limitation of liability

The site is provided "as is". I don't guarantee uninterrupted availability and am not liable for indirect damages from using the content, to the extent permitted by law.

## Changes and governing law

I may update these terms and will show the date at the top. These terms are governed by Vietnamese law.

${CONTACT_EN}
`,
    },
  },

  "ban-tin-email": {
    updated: "2026-12-09",
    vi: {
      title: "Chính sách bản tin & email",
      summary: "Cách mình gửi bản tin: đăng ký hai bước, tối đa 1 thư mỗi ngày và huỷ chỉ với một chạm.",
      body: `## Tóm tắt nhanh

- Đăng ký **hai bước**: bạn phải xác nhận qua email, chưa xác nhận thì mình không gửi.
- Mỗi thư có liên kết **huỷ một chạm** và đổi chủ đề.
- Huỷ xong là ngừng gửi ngay (cam kết chậm nhất 24 giờ).
- Tối đa **1 thư/24 giờ/người**.
- Thư quảng cáo có nhãn **[QC]** trong tiêu đề.
- Có hiệu lực từ 09/12/2026.

## Bạn nhận được gì

Bản tin có hai chủ đề, bạn chọn một hoặc cả hai:

- **Chủ quán:** vận hành quán cà phê/F&B.
- **Cộng đồng game:** làm game, pixel art, Godot và cộng đồng game.

## Dữ liệu lưu khi đăng ký

Email, tên (tuỳ chọn), chủ đề đã chọn, ngôn ngữ, trang nơi bạn đăng ký, câu đồng ý đã hiển thị, mã băm IP (không lưu IP thô), thời điểm đăng ký/xác nhận/huỷ và nhật ký gửi thư. Xem thêm [Chính sách quyền riêng tư](/chinh-sach/quyen-rieng-tu).

## Đăng ký hai bước

Sau khi đăng ký, mình gửi một email xác nhận. Chỉ khi bạn bấm xác nhận, bạn mới nhận bản tin.

## Tần suất và nhãn quảng cáo

Mình gửi tối đa 1 thư trong 24 giờ cho mỗi người. Thư mang tính quảng cáo có nhãn [QC] ở đầu tiêu đề, theo quy định chống thư rác (Nghị định 91/2020/NĐ-CP).

## Huỷ đăng ký và đổi chủ đề

Mỗi thư đều có liên kết huỷ một chạm và liên kết đổi chủ đề. Khi bạn huỷ, mình ngừng gửi ngay, chậm nhất trong 24 giờ.

## Sau khi huỷ

Mình chỉ giữ email và thời điểm huỷ để không gửi lại cho bạn. Nếu muốn xoá hoàn toàn, hãy gửi yêu cầu qua email bên dưới.

## Bên gửi thư

Thư có thể được gửi qua Cloudflare hoặc Resend (khi được bật). Xem danh sách bên xử lý trong Chính sách quyền riêng tư.

## Liên hệ

${CONTACT_VI}
`,
    },
    en: {
      title: "Newsletter & Email Policy",
      summary: "How the newsletter works: two-step signup, at most one email a day, and one-tap unsubscribe.",
      body: `## Quick summary

- **Two-step** signup: you must confirm by email; until then I send nothing.
- Every email has a **one-tap unsubscribe** and topic-change link.
- I stop sending as soon as you unsubscribe (at the latest within 24 hours).
- At most **1 email per 24 hours per person**.
- Promotional emails carry **[QC]** (Vietnamese for "ad") in the subject.
- Effective 09/12/2026 (9 December 2026).

## What you get

Two topics, pick one or both:

- **Café owners ("Chủ quán"):** running a café/F&B business.
- **Game community ("Cộng đồng game"):** making games, pixel art, Godot and the game community.

## Data stored at signup

Email, name (optional), chosen topics, language, the page you signed up on, the consent text shown, an IP hash (no raw IP), signup/confirmation/unsubscribe times and the sending log. See the [Privacy Policy](/en/chinh-sach/quyen-rieng-tu).

## Two-step signup

After you sign up I send a confirmation email. You only receive the newsletter once you click to confirm.

## Frequency and ad label

At most 1 email per 24 hours per person. Promotional emails are labelled [QC] at the start of the subject, per anti-spam rules (Decree 91/2020/ND-CP).

## Unsubscribe and change topics

Every email has a one-tap unsubscribe link and a topic-change link. When you unsubscribe I stop sending immediately, at the latest within 24 hours.

## After you unsubscribe

I keep only your email and unsubscribe time so I don't email you again. For full deletion, ask by email below.

## Senders

Emails may be sent via Cloudflare or Resend (when enabled). See the list of processors in the Privacy Policy.

## Contact

${CONTACT_EN}
`,
    },
  },

  cookie: {
    updated: "2026-12-09",
    vi: {
      title: "Chính sách cookie",
      summary: "Website chỉ dùng cookie cần thiết, không có cookie quảng cáo hay theo dõi của bên thứ ba.",
      body: `## Tóm tắt nhanh

- Chỉ dùng **cookie cần thiết**.
- Không có cookie quảng cáo hoặc theo dõi của bên thứ ba.
- Thống kê truy cập bằng Cloudflare Web Analytics, không cookie.
- Có hiệu lực từ 09/12/2026.

## Cookie là gì

Cookie là tệp nhỏ được trình duyệt lưu lại để website nhớ một số thiết lập.

## Cookie mình sử dụng

- **bc_mode:** ghi nhớ giao diện sáng/tối bạn chọn. Lưu 1 năm.
- **Cookie phiên đăng nhập quản trị:** HttpOnly, lưu 30 ngày, chỉ dành cho người quản trị, khách truy cập không có cookie này.

## Cookie mình không dùng

Không cookie quảng cáo, không cookie theo dõi của bên thứ ba. Cloudflare Web Analytics không dùng cookie và không theo dõi cá nhân.

## Quản lý cookie

Bạn có thể xoá hoặc chặn cookie trong cài đặt trình duyệt. Nếu xoá bc_mode, giao diện chỉ trở về mặc định.

## Liên hệ

Xem thêm [Chính sách quyền riêng tư](/chinh-sach/quyen-rieng-tu). ${CONTACT_VI}
`,
    },
    en: {
      title: "Cookie Policy",
      summary: "The site uses only necessary cookies, with no third-party advertising or tracking cookies.",
      body: `## Quick summary

- Only **necessary cookies**.
- No third-party advertising or tracking cookies.
- Traffic stats via Cloudflare Web Analytics, cookie-free.
- Effective 09/12/2026 (9 December 2026).

## What cookies are

Cookies are small files your browser stores so a website can remember some settings.

## Cookies I use

- **bc_mode:** remembers your light/dark theme. Kept for 1 year.
- **Admin session cookie:** HttpOnly, kept 30 days, for the administrator only; visitors don't get this cookie.

## Cookies I don't use

No advertising cookies and no third-party tracking cookies. Cloudflare Web Analytics uses no cookies and does no personal tracking.

## Managing cookies

You can delete or block cookies in your browser settings. Deleting bc_mode just resets the theme to default.

## Contact

See also the [Privacy Policy](/en/chinh-sach/quyen-rieng-tu). ${CONTACT_EN}
`,
    },
  },
};

export const POLICY_LIST = Object.entries(POLICIES).map(([slug, p]) => ({ slug, vi: p.vi.title, en: p.en.title }));
