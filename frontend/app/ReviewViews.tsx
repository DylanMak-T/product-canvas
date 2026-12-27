import { useState } from "react";
import { FileWarning, ChevronRight } from "lucide-react";
import {
  type Check,
  dimension,
  match,
  percent,
  groupProducts,
} from "./reviewModel";

type ViewProps = { checks: Check[]; sizes: string[]; open: (i: Check) => void };

function Thumbnail({ url }: { url: string }) {
  const [error, fail] = useState(false);
  if (error) return <span>预览不可用，点开检查</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      alt=""
      loading="lazy"
      src={url + "?thumb=true"}
      onError={() => fail(true)}
    />
  );
}

export function SeriesView({
  checks,
  sizes,
  open,
  size,
  resize,
  url,
}: ViewProps & {
  size: string;
  resize: (size: string) => void;
  url: (check: Check) => string;
}) {
  const group = checks.filter((i) => dimension(i) === size);
  const available = group.every((i) => i.series_issues);
  const issues = group.filter((i) => match(i, "系列差异")).length;
  const count = group.filter((i) => !i.failure).length;
  const backgrounds = [...new Set(group.map((i) => i.background))];
  return (
    <section className="seriesView">
      <div className="seriesLead">
        <select
          aria-label="对比尺寸"
          value={size}
          onChange={(e) => resize(e.target.value)}
        >
          {sizes.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <strong>
          {group.length} 款 ·{" "}
          {count < 2
            ? "可比成品不足两款"
            : !available
              ? "请在新版窗口核对差异"
              : issues + " 款有系列差异"}
        </strong>
        <span>同尺寸全部款式，点图逐张检查</span>
      </div>
      <div className="seriesGrid">
        {group.map((i) => (
          <button
            key={i.seq}
            onClick={() => open(i)}
            aria-label={"检查 " + i.sku}
          >
            <span className="seriesPhoto">
              {i.failure ? (
                <>
                  <FileWarning />
                  缺少成品
                </>
              ) : (
                <Thumbnail url={url(i)} />
              )}
            </span>
            <strong>
              <span className="cuttext">{i.sku}</span>
              <ChevronRight size={16} />
            </strong>
            {i.failure ? (
              <span className="issueLine" data-level="严重">
                {i.failure}
              </span>
            ) : (
              <>
                <span className="seriesFacts">
                  <span>背景 {backgrounds.indexOf(i.background) + 1}</span>
                  <span>占比 {i.fill === null ? "—" : percent(i.fill)}</span>
                </span>
                <span className="seriesFacts">
                  中心 {i.center ? i.center.map(percent).join(" / ") : "未测量"}
                </span>
                <span
                  className="issueLine"
                  data-level={
                    i.series_issues?.includes("中心") ? "一般" : undefined
                  }
                >
                  {!i.series_issues
                    ? "请查看逐张提示"
                    : i.series_issues.length
                      ? i.series_issues.join("、") + "差异"
                      : !i.compared
                        ? "未比较"
                        : !i.center
                          ? "构图未测量"
                          : "未提示系列差异"}
                </span>
              </>
            )}
          </button>
        ))}
      </div>
      <p>
        背景编号相同表示使用同一素材。中心按从左、从上的距离计算，主体占比为商品长边与画布短边之比。缺项不参与比较。
      </p>
    </section>
  );
}

function status(i: Check) {
  if (i.failure) return "缺项";
  if (i.fidelity?.changed) return "保真差异";
  return (
    i.hints[0]?.level ??
    (!i.fidelity
      ? "未设保护区"
      : match(i, "未完整比对")
        ? "未完整比对"
        : "无提示")
  );
}

export function DeliveryView({
  checks,
  sizes,
  open,
  confirmed,
  confirm,
}: ViewProps & { confirmed: boolean; confirm: (value: boolean) => void }) {
  const missing = checks.filter((i) => i.failure);
  const count = (filter: string) =>
    filter === "系列差异" && checks.some((i) => !i.series_issues)
      ? "未获取"
      : checks.filter((i) => match(i, filter)).length + " 张";
  return (
    <section className="deliveryView">
      <h3>整批交付 · 计划 {checks.length} 张</h3>
      <p>
        筛选只影响预览。ZIP 含全部可用
        PNG、交付清单和质检报告。点下表中的状态可逐张核对。
      </p>
      <div className="deliveryStats">
        {["严重", "系列差异", "保真差异", "未完整比对"].map((label) => (
          <div key={label}>
            {label}
            <strong>{count(label)}</strong>
          </div>
        ))}
      </div>
      {missing.length > 0 && (
        <div className="missingList">
          <strong>未完整交付 · 缺 {missing.length} 张</strong>
          <div>
            {missing.map((i) => (
              <button key={i.seq} onClick={() => open(i)}>
                {i.sku} · {dimension(i)} · {i.failure}
                <ChevronRight size={15} />
              </button>
            ))}
          </div>
          {missing.length < checks.length ? (
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => confirm(e.target.checked)}
              />
              我已核对缺项，仅下载已有的 {checks.length - missing.length} 张
            </label>
          ) : (
            <span>暂无可用成品，请返回任务重试。</span>
          )}
        </div>
      )}
      <div className="deliveryTable">
        <table aria-label="款号与尺寸交付状态">
          <thead>
            <tr>
              <th>款号</th>
              {sizes.map((s) => (
                <th key={s}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groupProducts(checks).map((row) => {
              const first = row.values().next().value!;
              return (
                <tr key={first.product}>
                  <th scope="row">{first.sku}</th>
                  {sizes.map((s) => {
                    const i = row.get(s);
                    return (
                      <td key={s}>
                        {i ? (
                          <button
                            aria-label={i.sku + " " + s + " " + status(i)}
                            onClick={() => open(i)}
                            data-coverage={
                              match(i, "未完整比对") ? "partial" : undefined
                            }
                            data-level={
                              i.failure || i.fidelity?.changed
                                ? "严重"
                                : i.hints[0]?.level
                            }
                          >
                            {status(i)}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p>
        每格优先显示缺项、保护区差异或最高级别提示。未设保护区或只比对部分像素都计入「未完整比对」。各项可能重叠，无提示仍需人工核对包装。
      </p>
    </section>
  );
}
