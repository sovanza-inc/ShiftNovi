export const frequencyLabel = (f: string, at: string) => {
  if (f === "none") return "Saved only";
  const [kind, d] = f.split(":");
  const day = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"][Number(d)] ?? "";
  return kind === "weekly" ? `Weekly · ${day} ${at}` : `Fortnightly · ${day} ${at}`;
};

export const reportHref = (type: string, filters: Record<string, string>) => {
  const q = new URLSearchParams(filters).toString();
  return `/reports/${type}${q ? `?${q}` : ""}`;
};
