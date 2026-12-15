/**
 * The Portuguese (Portugal) dictionary, keyed by the English UI text, split by area in pt/.
 * Add a text here (or in its area file) to translate it; anything missing stays in English.
 */
import type { Pattern } from "./index";
import { APPS } from "./pt/apps";
import { MEDIA } from "./pt/media";
import { ONLINE } from "./pt/online";
import { PRODUCTIVITY } from "./pt/productivity";
import { SETTINGS } from "./pt/settings";
import { SHELL } from "./pt/shell";
import { SYSTEM } from "./pt/system";

export const PT: Record<string, string> = { ...ONLINE, ...MEDIA, ...PRODUCTIVITY, ...APPS, ...SYSTEM, ...SETTINGS, ...SHELL };

/** Texts with numbers or names in them, tried in order when there is no exact match. */
export const PT_PATTERNS: ReadonlyArray<Pattern> = [
  [/^From (.+)$/, "De $1"],
  [/^(\d+)\.(\d) s$/, "$1,$2 s"],
  [/^(\d+)m ago$/, "há $1 min"],
  [/^(\d+)h ago$/, "há $1 h"],
  [/^(\d+)d ago$/, "há $1 d"],
  [/^in (\d+)m$/, "daqui a $1 min"],
  [/^in (\d+)h$/, "daqui a $1 h"],
  [/^in (\d+)d$/, "daqui a $1 d"],
  [/^in (\d+) min$/, "daqui a $1 min"],
  [/^Add (.+) to the dock$/, (t, name) => `Adicionar ${t(name)} à dock`],
  [/^Remove (.+) from the dock$/, (t, name) => `Remover ${t(name)} da dock`],
  [/^Pin (.+) to the dock$/, (t, name) => `Afixar ${t(name)} na dock`],
  [/^Unpin (.+)$/, (t, name) => `Desafixar ${t(name)}`],
  [/^(\d+) of (\d+) done$/, "$1 de $2 feitas"],
  [/^Next: (.+)$/, "A seguir: $1"],
  [/^Mark "(.+)" done$/, 'Marcar "$1" como feita'],
  [/^WhatsApp: (\d+) unread, last from (.+)$/, "WhatsApp: $1 por ler, a última de $2"],
  [/^(.+) net revenue for the past 30 days\.$/, "Receitas líquidas no $1 nos últimos 30 dias."],
  [/^(.+) revenue over 14 days, this week against last\.$/, "Receitas no $1 em 14 dias, esta semana contra a anterior."],
  [/^([A-Za-z -]+): (On|Off)$/, (t, what, state) => `${t(what)}: ${t(state)}`],
  [/^Volume (\d+)%\. Scroll to adjust\.$/, "Volume $1%. Desloca a roda para ajustar."],
  [/^Battery (\S+)% · (.+)$/, (t, pct, state) => `Bateria ${pct}% · ${state.endsWith(" left") ? `restam ${state.slice(0, -5)}` : t(state)}`],
  [/^((?:\d+h ?)?(?:\d+m)?) left$/, "restam $1"],
  [/^(\d+) of (\d+) buttons$/, "$1 de $2 botões"],
  [/^(\d+) connected$/, (_t, n) => `${n} ${n === "1" ? "ligado" : "ligados"}`],
  [/^Up to (\d+) buttons\. Turn one off to add another\.$/, "Até $1 botões. Desliga um para pôr outro."],
  [/^Put (.+) on the tile$/, (t, name) => `Pôr ${t(name)} no mosaico`],
  [/^Remove (.+) from the tile$/, (t, name) => `Tirar ${t(name)} do mosaico`],
  [/^Version (.+)$/, "Versão $1"],
  [/^SparkDock (\S+) is ready$/, "SparkDock $1 está pronto"],
  [/^SparkDock (\S+) is ready\. Restart to update\.$/, "O SparkDock $1 está pronto. Reinicia para atualizar."],
  [/^Downloading (\S*) · (\d+)%$/, "A descarregar $1 · $2%"],
  [/^Downloading (\S*)…$/, "A descarregar $1…"],
  [/^What's new in (.+)$/, "Novidades da $1"],
  [/^(\d+)-hour$/, "$1 horas"],
  [/^Memory: (.+) used out of (.+)$/, "Memória: $1 usados de $2"],
  [/^(\d+) more alerts? held in quiet hours$/, "Mais $1 alerta(s) retido(s) nas horas de silêncio"],
  // Weather summaries: "Mostly clear in Lisboa".
  [/^(.+) in ([^ ].*)$/, (t, what, place) => (t(what) !== what ? `${t(what)} em ${place}` : `${what} in ${place}`)],
  [/^Clear (.+)$/, (t, name) => `Limpar ${t(name)}`],
  [/^Open (.+)$/, (t, name) => `Abrir ${t(name)}`],
  [/^Remove (.+)$/, (t, name) => `Remover ${t(name)}`],
  [/^(\d+) notifications? · click one to open the app$/, (_t, n) => `${n} ${n === "1" ? "notificação" : "notificações"} · clica numa para abrir a app`],
  [/^(\d+) notifications?$/, (_t, n) => `${n} ${n === "1" ? "notificação" : "notificações"}`],
  [/^(\d+) items?$/, "$1 item(ns)"],
  [/^(\d+) days? left$/, "$1 dia(s) restante(s)"],
];
