import "./style.css";
export const metadata = {
  icons: { icon: "/mark.svg" },
  title: "Product Canvas · 商品画布",
  description: "在 Mac 上合成、调整和导出商品主图。",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
