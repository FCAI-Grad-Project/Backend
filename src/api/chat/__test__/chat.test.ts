import { describe, it, expect, beforeAll, afterAll } from "bun:test";
import request from "supertest";
import { StatusCodes } from "http-status-codes";
import { AccountStatus } from "../../../models/enums";
import { app } from "../../../app";
import { db } from "../../../lib/db";

const BASE = "/api/chat";
const AUTH_BASE = "/api/auth";

const USER = { email: "user@app.com", password: "User@123456" };

async function login(credentials = USER) {
  const { body } = await request(app).post(`${AUTH_BASE}/login`).send(credentials);
  return body.data as { access_token: string; refresh_token: string };
}

function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// --- Setup --------------------------------------------------------------------

let user_token: string;
let user_id: string;
let other_token: string;
let other_user_id: string;

const other_email = `chat-other-${Date.now()}@test.com`;
const other_password = "Other@123456";

beforeAll(async () => {
  const { access_token } = await login();
  user_token = access_token;

  const user = await db.user.findUnique({ where: { email: USER.email } });
  user_id = user!.id;

  const hashed = await Bun.password.hash(other_password);
  const other = await db.user.create({
    data: {
      email: other_email,
      hashed_password: hashed,
      account_status: AccountStatus.ACTIVE,
    },
  });
  other_user_id = other.id;
  const { access_token: ot } = await login({ email: other_email, password: other_password });
  other_token = ot;
});

afterAll(async () => {
  await db.user.deleteMany({ where: { email: other_email } });
});

// --- Helpers ------------------------------------------------------------------

async function createSession(token: string, title?: string) {
  const { body } = await request(app)
    .post(`${BASE}/sessions`)
    .set(authHeader(token))
    .send(title ? { title } : {});
  return body.data as { id: string; title: string };
}

// --- GET /sessions ------------------------------------------------------------

describe("GET /chat/sessions", () => {
  let session_id: string;

  beforeAll(async () => {
    const s = await createSession(user_token, "Listed Session");
    session_id = s.id;
  });

  afterAll(async () => {
    await db.chatSession.deleteMany({ where: { id: session_id } });
  });

  it("401: unauthenticated cannot list sessions", async () => {
    const { status } = await request(app).get(`${BASE}/sessions`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("200: returns sessions list with pagination", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/sessions`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.success).toBeTrue();
    expect(body.data.sessions).toBeArray();
    expect(typeof body.data.total).toBe("number");
    expect(body.data.page).toBe(1);
    expect(body.data.limit).toBe(20);
  });

  it("200: created session appears in the list", async () => {
    const { body } = await request(app)
      .get(`${BASE}/sessions`)
      .set(authHeader(user_token));
    const ids = body.data.sessions.map((s: any) => s.id);
    expect(ids).toContain(session_id);
  });

  it("200: other user does not see this user's sessions", async () => {
    const { body } = await request(app)
      .get(`${BASE}/sessions`)
      .set(authHeader(other_token));
    const ids = body.data.sessions.map((s: any) => s.id);
    expect(ids).not.toContain(session_id);
  });

  it("200: pagination params are respected", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/sessions?page=2&limit=5`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.page).toBe(2);
    expect(body.data.limit).toBe(5);
  });
});

// --- POST /sessions -----------------------------------------------------------

describe("POST /chat/sessions", () => {
  const created_ids: string[] = [];

  afterAll(async () => {
    if (created_ids.length)
      await db.chatSession.deleteMany({ where: { id: { in: created_ids } } });
  });

  it("401: unauthenticated cannot create a session", async () => {
    const { status } = await request(app)
      .post(`${BASE}/sessions`)
      .send({ title: "Unauthorized" });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("201: creates a session with a provided title", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/sessions`)
      .set(authHeader(user_token))
      .send({ title: "My Chat" });
    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.title).toBe("My Chat");
    created_ids.push(body.data.id);
  });

  it("201: creates a session with default title when no title given", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/sessions`)
      .set(authHeader(user_token))
      .send({});
    expect(status).toBe(StatusCodes.CREATED);
    expect(body.data.title).toBe("New Chat");
    created_ids.push(body.data.id);
  });

  it("201: session has id, title, created_at, updated_at", async () => {
    const { body } = await request(app)
      .post(`${BASE}/sessions`)
      .set(authHeader(user_token))
      .send({ title: "Shape Check" });
    expect(body.data.id).toBeString();
    expect(body.data.title).toBeString();
    expect(body.data.created_at).toBeDefined();
    expect(body.data.updated_at).toBeDefined();
    created_ids.push(body.data.id);
  });
});

// --- PATCH /sessions/:session_id ----------------------------------------------

describe("PATCH /chat/sessions/:session_id", () => {
  let session_id: string;
  let other_session_id: string;

  beforeAll(async () => {
    const [s1, s2] = await Promise.all([
      createSession(user_token, "Rename Me"),
      createSession(other_token, "Other Session"),
    ]);
    session_id = s1.id;
    other_session_id = s2.id;
  });

  afterAll(async () => {
    await db.chatSession.deleteMany({
      where: { id: { in: [session_id, other_session_id] } },
    });
  });

  it("401: unauthenticated cannot rename a session", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/sessions/${session_id}`)
      .send({ title: "Hacked" });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("400: missing title returns bad request", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/sessions/${session_id}`)
      .set(authHeader(user_token))
      .send({});
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: blank title returns bad request", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/sessions/${session_id}`)
      .set(authHeader(user_token))
      .send({ title: "   " });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("200: owner can rename their session", async () => {
    const { status, body } = await request(app)
      .patch(`${BASE}/sessions/${session_id}`)
      .set(authHeader(user_token))
      .send({ title: "Renamed Title" });
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.title).toBe("Renamed Title");
  });

  it("404: cannot rename another user's session", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/sessions/${other_session_id}`)
      .set(authHeader(user_token))
      .send({ title: "Stolen Title" });
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: non-existent session returns 404", async () => {
    const { status } = await request(app)
      .patch(`${BASE}/sessions/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(user_token))
      .send({ title: "Ghost" });
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });
});

// --- DELETE /sessions/:session_id ---------------------------------------------

describe("DELETE /chat/sessions/:session_id", () => {
  let other_session_id: string;

  beforeAll(async () => {
    const s = await createSession(other_token, "Other To Guard");
    other_session_id = s.id;
  });

  afterAll(async () => {
    await db.chatSession.deleteMany({ where: { id: other_session_id } });
  });

  it("401: unauthenticated cannot delete a session", async () => {
    const s = await createSession(user_token, "Temp");
    const { status } = await request(app).delete(`${BASE}/sessions/${s.id}`);
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
    await db.chatSession.delete({ where: { id: s.id } });
  });

  it("404: cannot delete another user's session", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/sessions/${other_session_id}`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: non-existent session returns 404", async () => {
    const { status } = await request(app)
      .delete(`${BASE}/sessions/clxxxxxxxxxxxxxxxxxxxxxxxxx`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("200: owner can delete their own session", async () => {
    const s = await createSession(user_token, "Delete Me");
    const { status, body } = await request(app)
      .delete(`${BASE}/sessions/${s.id}`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.message).toMatch(/deleted/i);
  });
});

// --- GET /sessions/:session_id/messages ---------------------------------------

describe("GET /chat/sessions/:session_id/messages", () => {
  let session_id: string;
  let other_session_id: string;
  let interaction_id: string;

  beforeAll(async () => {
    const [s1, s2] = await Promise.all([
      createSession(user_token, "With Messages"),
      createSession(other_token, "Other Messages"),
    ]);
    session_id = s1.id;
    other_session_id = s2.id;

    const interaction = await db.aIInteraction.create({
      data: {
        user_id,
        session_id,
        user_message: "What is a good high-protein meal?",
        ai_response: "Try grilled chicken with quinoa.",
      },
    });
    interaction_id = interaction.id;
  });

  afterAll(async () => {
    await db.aIInteraction.deleteMany({ where: { id: interaction_id } });
    await db.chatSession.deleteMany({
      where: { id: { in: [session_id, other_session_id] } },
    });
  });

  it("401: unauthenticated cannot get messages", async () => {
    const { status } = await request(app).get(
      `${BASE}/sessions/${session_id}/messages`,
    );
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("200: owner gets messages with pagination", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/sessions/${session_id}/messages`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.interactions).toBeArray();
    expect(typeof body.data.total).toBe("number");
    expect(body.data.page).toBe(1);
    expect(body.data.limit).toBe(50);
  });

  it("200: created interaction appears in the messages", async () => {
    const { body } = await request(app)
      .get(`${BASE}/sessions/${session_id}/messages`)
      .set(authHeader(user_token));
    const ids = body.data.interactions.map((i: any) => i.id);
    expect(ids).toContain(interaction_id);
  });

  it("200: interaction has expected shape", async () => {
    const { body } = await request(app)
      .get(`${BASE}/sessions/${session_id}/messages`)
      .set(authHeader(user_token));
    const interaction = body.data.interactions.find(
      (i: any) => i.id === interaction_id,
    );
    expect(interaction.user_message).toBe("What is a good high-protein meal?");
    expect(interaction.ai_response).toBe("Try grilled chicken with quinoa.");
    expect(interaction.is_reported).toBeDefined();
    expect(interaction.created_at).toBeDefined();
  });

  it("404: cannot access another user's session messages", async () => {
    const { status } = await request(app)
      .get(`${BASE}/sessions/${other_session_id}/messages`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: non-existent session returns 404", async () => {
    const { status } = await request(app)
      .get(`${BASE}/sessions/clxxxxxxxxxxxxxxxxxxxxxxxxx/messages`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("200: pagination params are respected", async () => {
    const { status, body } = await request(app)
      .get(`${BASE}/sessions/${session_id}/messages?page=1&limit=10`)
      .set(authHeader(user_token));
    expect(status).toBe(StatusCodes.OK);
    expect(body.data.page).toBe(1);
    expect(body.data.limit).toBe(10);
  });
});

// --- POST /interactions/:interaction_id/report --------------------------------

describe("POST /chat/interactions/:interaction_id/report", () => {
  let session_id: string;
  let interaction_id: string;
  let other_interaction_id: string;

  beforeAll(async () => {
    const s = await createSession(user_token, "Report Session");
    session_id = s.id;

    const [i1, i2] = await Promise.all([
      db.aIInteraction.create({
        data: {
          user_id,
          session_id,
          user_message: "Tell me about calories.",
          ai_response: "Calories are units of energy.",
        },
      }),
      db.aIInteraction.create({
        data: {
          user_id: other_user_id,
          session_id,
          user_message: "Other user message.",
          ai_response: "Other response.",
        },
      }),
    ]);
    interaction_id = i1.id;
    other_interaction_id = i2.id;
  });

  afterAll(async () => {
    await db.aIInteraction.deleteMany({
      where: { id: { in: [interaction_id, other_interaction_id] } },
    });
    await db.chatSession.deleteMany({ where: { id: session_id } });
  });

  it("401: unauthenticated cannot report", async () => {
    const { status } = await request(app)
      .post(`${BASE}/interactions/${interaction_id}/report`)
      .send({ reason: "NOT_HELPFUL" });
    expect(status).toBe(StatusCodes.UNAUTHORIZED);
  });

  it("400: missing reason returns bad request", async () => {
    const { status } = await request(app)
      .post(`${BASE}/interactions/${interaction_id}/report`)
      .set(authHeader(user_token))
      .send({});
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: invalid reason enum returns bad request", async () => {
    const { status } = await request(app)
      .post(`${BASE}/interactions/${interaction_id}/report`)
      .set(authHeader(user_token))
      .send({ reason: "INVALID_REASON" });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("400: details exceeding 1000 chars returns bad request", async () => {
    const { status } = await request(app)
      .post(`${BASE}/interactions/${interaction_id}/report`)
      .set(authHeader(user_token))
      .send({ reason: "OTHER", details: "x".repeat(1001) });
    expect(status).toBe(StatusCodes.BAD_REQUEST);
  });

  it("404: cannot report another user's interaction", async () => {
    const { status } = await request(app)
      .post(`${BASE}/interactions/${other_interaction_id}/report`)
      .set(authHeader(user_token))
      .send({ reason: "NOT_HELPFUL" });
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("404: non-existent interaction returns 404", async () => {
    const { status } = await request(app)
      .post(`${BASE}/interactions/clxxxxxxxxxxxxxxxxxxxxxxxxx/report`)
      .set(authHeader(user_token))
      .send({ reason: "OTHER" });
    expect(status).toBe(StatusCodes.NOT_FOUND);
  });

  it("200: owner can report an interaction with a valid reason", async () => {
    const { status, body } = await request(app)
      .post(`${BASE}/interactions/${interaction_id}/report`)
      .set(authHeader(user_token))
      .send({ reason: "NOT_HELPFUL", details: "The answer was too vague." });
    expect(status).toBe(StatusCodes.OK);
    expect(body.message).toMatch(/report/i);
  });

  it("409: reporting an already-reported interaction returns conflict", async () => {
    const { status } = await request(app)
      .post(`${BASE}/interactions/${interaction_id}/report`)
      .set(authHeader(user_token))
      .send({ reason: "WRONG_INFORMATION" });
    expect(status).toBe(StatusCodes.CONFLICT);
  });
});
