// API response shapes shared by client and server.

export type HealthResponse = {
  ok: boolean;
  db: "ok" | "down";
};
