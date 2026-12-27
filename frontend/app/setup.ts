export type Setup = {
  seen: boolean;
  folder: string;
  state: "empty" | "incomplete" | "missing" | "recognized";
  free_gb: number;
  missing: string[];
};
export function statusText(s: Setup) {
  switch (s.state) {
    case "empty":
      return "未选择模型";
    case "missing":
      return "找不到原目录";
    case "incomplete":
      return "目录不完整";
    case "recognized":
      return "已识别目录 · 未验证推理";
  }
}
export const install = "uv tool install mflux";
export const download =
  'uvx hf download black-forest-labs/FLUX.2-klein-4B --exclude "flux-2-klein-4b.safetensors" --local-dir "$HOME/Models/FLUX.2-klein-4B"';
