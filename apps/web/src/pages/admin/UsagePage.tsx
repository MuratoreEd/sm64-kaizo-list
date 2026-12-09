import type { UsageMeter, UsageService } from "@kaizo/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../../api";
import { RequireRole } from "../../auth";
import { QueryView } from "../../components";

export function UsagePage() {
  return (
    <RequireRole role="admin">
      <Usage />
    </RequireRole>
  );
}

/** Amber from 70%, red from 90%. */
const WARN = 0.7;
const CRITICAL = 0.9;

function Usage() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ["admin", "usage"], queryFn: () => api.admin.usage() });
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    try {
      client.setQueryData(["admin", "usage"], await api.admin.usage(true));
    } finally {
      setRefreshing(false);
    }
  };
  return (
    <>
      <h1>Service usage</h1>
      <p className="muted">
        How close the site is to its free-tier limits. Amber from {WARN * 100}%, red from {CRITICAL * 100}%. Figures can lag by a few minutes.
      </p>
      <QueryView query={query}>
        {(report) => (
          <>
            <p className="row muted">
              Checked {new Date(report.checkedAt).toLocaleString()}
              <button className="secondary" disabled={refreshing} onClick={refresh}>
                {refreshing ? "Refreshing…" : "Refresh"}
              </button>
            </p>
            <Summary services={report.services} />
            <ul className="plain stack">
              {report.services.map((s) => (
                <Service key={s.name} service={s} />
              ))}
            </ul>
          </>
        )}
      </QueryView>
    </>
  );
}

const share = (m: UsageMeter) => (m.limit ? m.used / m.limit : 0);
const level = (m: UsageMeter) => (share(m) >= CRITICAL ? "critical" : share(m) >= WARN ? "warning" : "ok");

/** One line up top naming whatever needs attention, so nobody has to scan every bar. */
function Summary({ services }: { services: UsageService[] }) {
  const hot = services.flatMap((s) => s.meters.filter((m) => level(m) !== "ok").map((m) => ({ s, m })));
  const broken = services.filter((s) => s.status !== "ok");
  if (!hot.length && !broken.length) return <p className="usage-summary"><span className="usage-icon is-ok">✓</span> Everything is under {WARN * 100}% of its limit.</p>;
  return (
    <div className="usage-summary stack">
      {hot.map(({ s, m }) => (
        <p key={s.name + m.label}>
          <Icon level={level(m)} /> {s.name} {m.label.toLowerCase()} at {pct(share(m))}
        </p>
      ))}
      {broken.map((s) => (
        <p key={s.name} className="muted">
          – {s.name}: {s.status === "unconfigured" ? "not set up" : "couldn’t read"}
        </p>
      ))}
    </div>
  );
}

function Service({ service }: { service: UsageService }) {
  return (
    <li className="card">
      <h2>{service.name}</h2>
      {service.status === "unconfigured" && <p className="muted">Not set up. {service.message}</p>}
      {service.status === "error" && <p className="error">Couldn’t read usage: {service.message}</p>}
      {service.meters.length > 0 && (
        <div className="usage-meters">
          {service.meters.map((m) => (
            <Meter key={m.label} meter={m} />
          ))}
        </div>
      )}
    </li>
  );
}

/** Status is never colour alone: a symbol in the status colour, beside text in the normal ink. */
function Icon({ level }: { level: "ok" | "warning" | "critical" }) {
  return (
    <span className={`usage-icon is-${level}`} aria-label={level === "critical" ? "Near limit" : level === "warning" ? "Getting close" : "OK"}>
      {level === "critical" ? "✕" : level === "warning" ? "!" : "✓"}
    </span>
  );
}

const PERIOD = { now: "", day: "today", month: "this month" } as const;

function Meter({ meter }: { meter: UsageMeter }) {
  const lvl = level(meter);
  const amount = meter.limit == null ? fmt(meter.used, meter.unit) : `${fmt(meter.used, meter.unit)} of ${fmt(meter.limit, meter.unit)}`;
  const label = `${meter.label}: ${amount}${meter.limit ? ` (${pct(share(meter))})` : ""}`;
  return (
    <div className={`usage-meter is-${lvl}`} title={label}>
      <div className="row spread">
        <span>{meter.label}</span>
        <span>
          {meter.limit != null && (
            <strong>
              {lvl !== "ok" && <><Icon level={lvl} />{" "}</>}
              {pct(share(meter))}
            </strong>
          )}
        </span>
      </div>
      {meter.limit != null && (
        <div className="usage-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={meter.limit} aria-valuenow={meter.used}>
          <div className="usage-fill" style={{ width: `${Math.min(100, share(meter) * 100)}%` }} />
        </div>
      )}
      <div className="muted small-inline">
        {amount}
        {PERIOD[meter.period] && meter.limit == null ? ` ${PERIOD[meter.period]}` : ""}
        {meter.note && <> · {meter.note}</>}
      </div>
    </div>
  );
}

function pct(x: number) {
  const p = x * 100;
  return p === 0 ? "0%" : p < 1 ? "<1%" : `${p < 10 ? p.toFixed(1) : Math.round(p)}%`;
}

function fmt(n: number, unit: UsageMeter["unit"]) {
  if (unit === "bytes") {
    const units = ["B", "KB", "MB", "GB", "TB"];
    let i = 0;
    while (n >= 1000 && i < units.length - 1) {
      n /= 1000;
      i++;
    }
    return `${i === 0 ? n : n.toFixed(n < 10 ? 2 : 1)} ${units[i]}`;
  }
  return new Intl.NumberFormat("en", { notation: n >= 10_000 ? "compact" : "standard", maximumFractionDigits: 1 }).format(n);
}
