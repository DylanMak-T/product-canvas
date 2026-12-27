import { it, expect } from "vitest";
import { install, statusText, download, type Setup } from "./setup";
const base: Setup = {
  seen: true,
  folder: "",
  state: "empty",
  free_gb: 32,
  missing: [],
};
it("空目录状态不阻止编辑", () =>
  expect(statusText({ ...base, seen: false })).toBe("未选择模型"));
it("安装工具与下载权重保持独立", () => {
  expect(install).toBe("uv tool install mflux");
  expect(install).not.toContain("download");
});
it("模型识别和运行分开，未验证运行不宣布就绪", () => {
  expect(statusText(base)).toContain("未选择");
  expect(statusText({ ...base, state: "recognized" })).toContain("未验证");
  expect(statusText({ ...base, state: "missing" })).toContain("找不到");
  expect(statusText({ ...base, state: "incomplete" })).toContain("不完整");
});
it("手动下载仅包含本机模型目录所需组件", () => {
  expect(download).toContain("black-forest-labs/FLUX.2-klein-4B");
  expect(download).toContain('--exclude "flux-2-klein-4b.safetensors"');
});
