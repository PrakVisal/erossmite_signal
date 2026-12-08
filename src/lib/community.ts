// ErosSmite Community links (public, not secrets). Change the links here only.

export interface CommunityLink {
  id: "telegram" | "facebook" | "tiktok";
  short: string; // button label on the login page
  title: string; // tile title on the dashboard
  note: string;
  href: string;
}

export const COMMUNITY: CommunityLink[] = [
  { id: "telegram", short: "Telegram", title: "Telegram group", note: "Chat and updates", href: "https://t.me/noren2004" },
  { id: "facebook", short: "Facebook", title: "Facebook page", note: "News and posts", href: "https://www.facebook.com/share/1NkCR2LvSG/?mibextid=wwXIfr" },
  { id: "tiktok", short: "TikTok", title: "TikTok", note: "@esm.fx.community", href: "https://www.tiktok.com/@esm.fx.community" },
];
