"use client";
import { Cta } from "@/components/site/Cta";
import { Check } from "lucide-react";
import { useState } from "react";
import { useGlide } from "@/components/motion";
import { cx } from "@/components/ui";
import type { PublicPlans } from "@/lib/server";
import { PRICE } from "@/lib/pricing";

const euros = (cents: number) => `${(cents / 100).toLocaleString("pt-PT", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })} €`;

/** Apenas o que está disponível em Portugal hoje. */
const INCLUIDO = [
  "Página de marcações em seu nome, com perguntas adaptadas à sua atividade",
  "Horários realmente livres, calculados com o seu horário, as suas ausências e as suas deslocações",
  "Confirmação, lembrete na véspera e link para reagendar ou cancelar, por e-mail",
  "SMS automático depois de uma chamada perdida, a partir do seu telemóvel Android e do seu número",
  "Ficha completa de cada pedido: respostas, fotografias, morada, histórico",
  "Marcações ilimitadas, sem comissão",
];
const TAMBEM = [
  "A sua página à sua imagem: dez modelos, as suas cores, as suas fotografias e animações",
  "A sua equipa: um acesso para cada pessoa, com os seus serviços, férias e ausências",
  "Lista de espera que preenche os horários cancelados",
  "Opiniões verificadas de clientes que vieram mesmo",
  "Página de marcações em português e em francês",
];

export function PricingTable({ data }: { data: PublicPlans }) {
  const [interval, setInterval_] = useState<"month" | "year">("month");
  const { box, style } = useGlide<HTMLDivElement>(interval);
  const p = data.plans[0];
  if (!p) return null;
  const monthly = interval === "month" ? p.monthly_cents : Math.round(p.yearly_cents / 12);
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,21fr)_minmax(0,13fr)]">
      <div className="flex flex-col rounded-frame border border-ink bg-surface p-7 shadow-float md:p-9">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold text-ink">Veanio</h2>
          <div ref={box} role="radiogroup" aria-label="Período de faturação" className="relative inline-flex rounded-control border border-line bg-paper p-0.5 text-sm">
            <span aria-hidden className="glide absolute rounded-[5px] bg-ink" style={style} />
            {([["month", "Mensal"], ["year", "Anual · −15 %"]] as const).map(([v, l]) => (
              <button key={v} type="button" role="radio" aria-checked={interval === v} data-on={interval === v || undefined} onClick={() => setInterval_(v)}
                className={cx("relative rounded-[5px] px-3 py-1.5 font-medium transition-colors", interval === v ? "text-white" : "text-ink-muted hover:text-ink")}>{l}</button>
            ))}
          </div>
        </div>
        <p className="mt-6"><span className="tabular text-6xl font-semibold tracking-tight text-ink">{euros(monthly)}</span><span className="text-ink-muted"> / mês</span></p>
        <p className="mt-1 text-sm text-ink-muted">
          {interval === "year" ? `${euros(p.yearly_cents)} faturados uma vez por ano` : "Sem fidelização, cancela quando quiser"} · por empresa
        </p>
        {interval === "month" && (
          <button type="button" onClick={() => setInterval_("year")} className="mt-2 text-left text-sm font-medium text-signal-strong underline underline-offset-2">
            Ou {euros(Math.round(p.yearly_cents / 12))} por mês no plano anual ({euros(p.yearly_cents)} por ano, −15 %)
          </button>
        )}
        <p className="mt-1 text-xs text-ink-subtle">{PRICE.note}</p>
        <ul className="mt-7 flex-1 space-y-3">
          {INCLUIDO.map((t) => <li key={t} className="flex gap-2.5 text-ink"><Check aria-hidden className="mt-1 h-4 w-4 shrink-0 text-success" />{t}</li>)}
        </ul>
        <Cta href={`/pt/criar-conta?periode=${interval}`} tone="ink" className="mt-8 w-full">Experimentar grátis</Cta>
        <p className="mt-3 text-center text-sm text-ink-muted">{data.trial_days} dias de teste, sem cartão bancário.</p>
      </div>

      <div className="space-y-6">
        <div className="rounded-frame border border-line bg-surface p-7">
          <h2 className="font-semibold text-ink">E os SMS?</h2>
          <p className="mt-2 text-sm text-ink-muted">Depois de uma chamada perdida, o SMS sai do seu telemóvel Android, com o seu número e o seu tarifário. O Veanio não cobra nada por SMS.</p>
        </div>
        <div className="rounded-frame border border-line bg-surface p-7">
          <h2 className="font-semibold text-ink">Também incluído</h2>
          <ul className="mt-3 space-y-2 text-sm text-ink-muted">
            {TAMBEM.map((t) => <li key={t} className="flex gap-2"><Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-success" />{t}</li>)}
          </ul>
        </div>
      </div>
    </div>
  );
}
