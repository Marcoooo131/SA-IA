/** Typographie française : espace insécable avant ? ! : ; » € et après «, pour qu'aucun signe ne passe seul à la ligne. */
export const fr = (s: string) => s.replace(/ ([?!:;»€%])/g, "\u00a0$1").replace(/« /g, "«\u00a0").replace(/(\d) (\d{3}\b|h\b|min\b|SMS\b)/g, "$1\u00a0$2");
