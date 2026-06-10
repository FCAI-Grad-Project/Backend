import { describe, it, expect, mock } from "bun:test";
import { AIReportReason } from "../../../models/enums";
import type { ChatSession, AIInteraction } from "@prisma/client";
import { ChatService } from "../chat.service";
import type { IChatRepository, SessionSummary, InteractionSummary } from "../../../repositories/interfaces/IChatRepository";
import type { ILLMClient } from "../../../interfaces/ILLMClient";
import { NotFoundError } from "../../../errors/app.error";

// ─────────────────────────────────────────────
// Mock helpers
// ─────────────────────────────────────────────

function makeSession(overrides: Partial<ChatSession> = {}): ChatSession {
  return {
    id:         "session-1",
    user_id:    "user-1",
    title:      "Test Session",
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  } as ChatSession;
}

function makeInteraction(overrides: Partial<AIInteraction> = {}): AIInteraction {
  return {
    id:             "interaction-1",
    session_id:     "session-1",
    user_id:        "user-1",
    user_message:   "Hello",
    ai_response:    "Hi there",
    meal_id:        null,
    is_reported:    false,
    report_reason:  null,
    report_details: null,
    created_at:     new Date(),
    ...overrides,
  } as AIInteraction;
}

function makeMockRepo(): IChatRepository {
  return {
    findSessions:       mock(async () => []),
    countSessions:      mock(async () => 0),
    createSession:      mock(async () => makeSession()),
    findSession:        mock(async () => null),
    updateSession:      mock(async () => makeSession()),
    deleteSession:      mock(async () => undefined),
    findInteractions:   mock(async () => []),
    countInteractions:  mock(async () => 0),
    findInteraction:    mock(async () => null),
    updateInteraction:  mock(async () => makeInteraction()),
    createInteraction:  mock(async () => makeInteraction()),
    getRecentHistory:   mock(async () => []),
    getUserLLMContext:  mock(async () => null),
    getDailyLogForLLM:  mock(async () => null),
    getMealLLMContext:  mock(async () => null),
    getSessionTitleInfo: mock(async () => null),
  };
}

// Minimal LLM mock — stream_response is out-of-scope for unit tests
const mockLLM: ILLMClient = {} as any;

// ─────────────────────────────────────────────
// create_session
// ─────────────────────────────────────────────

describe("ChatService.create_session", () => {
  it("uses 'New Chat' when no title is provided", async () => {
    const repo = makeMockRepo();
    const service = new ChatService(repo, mockLLM);
    await service.create_session("user-1");
    expect(repo.createSession).toHaveBeenCalledWith("user-1", "New Chat");
  });

  it("uses 'New Chat' when title is whitespace-only", async () => {
    const repo = makeMockRepo();
    const service = new ChatService(repo, mockLLM);
    await service.create_session("user-1", "   ");
    expect(repo.createSession).toHaveBeenCalledWith("user-1", "New Chat");
  });

  it("trims and uses a custom title", async () => {
    const repo = makeMockRepo();
    const service = new ChatService(repo, mockLLM);
    await service.create_session("user-1", "  My Diet Plan  ");
    expect(repo.createSession).toHaveBeenCalledWith("user-1", "My Diet Plan");
  });
});

// ─────────────────────────────────────────────
// get_session
// ─────────────────────────────────────────────

describe("ChatService.get_session", () => {
  it("throws NotFoundError when session does not exist", async () => {
    const repo = makeMockRepo();
    // findSession returns null by default
    const service = new ChatService(repo, mockLLM);
    await expect(service.get_session("user-1", "missing")).rejects.toBeInstanceOf(NotFoundError);
  });

  it("returns the session when found", async () => {
    const repo = makeMockRepo();
    const session = makeSession({ id: "s-99" });
    (repo.findSession as ReturnType<typeof mock>).mockImplementation(async () => session);
    const service = new ChatService(repo, mockLLM);
    const result = await service.get_session("user-1", "s-99");
    expect(result.id).toBe("s-99");
  });
});

// ─────────────────────────────────────────────
// rename_session
// ─────────────────────────────────────────────

describe("ChatService.rename_session", () => {
  it("throws NotFoundError when session does not exist (ownership check)", async () => {
    const repo = makeMockRepo();
    const service = new ChatService(repo, mockLLM);
    await expect(
      service.rename_session("user-1", "missing", "New Title"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("calls updateSession with the new title", async () => {
    const repo = makeMockRepo();
    (repo.findSession as ReturnType<typeof mock>).mockImplementation(async () => makeSession());
    const service = new ChatService(repo, mockLLM);
    await service.rename_session("user-1", "session-1", "Renamed");
    expect(repo.updateSession).toHaveBeenCalledWith("session-1", { title: "Renamed" });
  });
});

// ─────────────────────────────────────────────
// delete_session
// ─────────────────────────────────────────────

describe("ChatService.delete_session", () => {
  it("throws NotFoundError when session does not exist", async () => {
    const repo = makeMockRepo();
    const service = new ChatService(repo, mockLLM);
    await expect(
      service.delete_session("user-1", "missing"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("calls deleteSession on the repository", async () => {
    const repo = makeMockRepo();
    (repo.findSession as ReturnType<typeof mock>).mockImplementation(async () => makeSession());
    const service = new ChatService(repo, mockLLM);
    await service.delete_session("user-1", "session-1");
    expect(repo.deleteSession).toHaveBeenCalledWith("session-1");
  });
});

// ─────────────────────────────────────────────
// get_sessions (pagination)
// ─────────────────────────────────────────────

describe("ChatService.get_sessions", () => {
  it("passes correct offset and limit to the repository (page 1)", async () => {
    const repo = makeMockRepo();
    const service = new ChatService(repo, mockLLM);
    await service.get_sessions("user-1", 1, 10);
    expect(repo.findSessions).toHaveBeenCalledWith("user-1", 0, 10);
  });

  it("passes correct offset for page 2 (offset = (page-1) × limit)", async () => {
    const repo = makeMockRepo();
    const service = new ChatService(repo, mockLLM);
    await service.get_sessions("user-1", 2, 10);
    expect(repo.findSessions).toHaveBeenCalledWith("user-1", 10, 10);
  });

  it("returns { sessions, total, page, limit }", async () => {
    const repo = makeMockRepo();
    (repo.countSessions as ReturnType<typeof mock>).mockImplementation(async () => 42);
    const service = new ChatService(repo, mockLLM);
    const result = await service.get_sessions("user-1", 3, 5);
    expect(result.total).toBe(42);
    expect(result.page).toBe(3);
    expect(result.limit).toBe(5);
  });
});

// ─────────────────────────────────────────────
// get_session_messages (pagination)
// ─────────────────────────────────────────────

describe("ChatService.get_session_messages", () => {
  it("throws NotFoundError when session does not exist", async () => {
    const repo = makeMockRepo();
    const service = new ChatService(repo, mockLLM);
    await expect(
      service.get_session_messages("user-1", "missing", 1, 10),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("passes correct offset to the repository", async () => {
    const repo = makeMockRepo();
    (repo.findSession as ReturnType<typeof mock>).mockImplementation(async () => makeSession());
    const service = new ChatService(repo, mockLLM);
    await service.get_session_messages("user-1", "session-1", 2, 20);
    expect(repo.findInteractions).toHaveBeenCalledWith("session-1", 20, 20); // (2-1)*20 = 20
  });

  it("returns { interactions, total, page, limit }", async () => {
    const repo = makeMockRepo();
    (repo.findSession as ReturnType<typeof mock>).mockImplementation(async () => makeSession());
    (repo.countInteractions as ReturnType<typeof mock>).mockImplementation(async () => 15);
    const service = new ChatService(repo, mockLLM);
    const result = await service.get_session_messages("user-1", "session-1", 1, 10);
    expect(result.total).toBe(15);
    expect(result.page).toBe(1);
    expect(result.limit).toBe(10);
  });
});

// ─────────────────────────────────────────────
// report_interaction
// ─────────────────────────────────────────────

describe("ChatService.report_interaction", () => {
  it("throws NotFoundError when interaction does not exist or doesn't belong to user", async () => {
    const repo = makeMockRepo();
    const service = new ChatService(repo, mockLLM);
    await expect(
      service.report_interaction("user-1", "missing", AIReportReason.NOT_HELPFUL),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("throws 409 when interaction is already reported", async () => {
    const repo = makeMockRepo();
    (repo.findInteraction as ReturnType<typeof mock>).mockImplementation(async () =>
      makeInteraction({ is_reported: true }),
    );
    const service = new ChatService(repo, mockLLM);
    await expect(
      service.report_interaction("user-1", "interaction-1", AIReportReason.WRONG_INFORMATION),
    ).rejects.toMatchObject({ statusCode: 409 });
  });

  it("calls updateInteraction with is_reported=true and the reason", async () => {
    const repo = makeMockRepo();
    (repo.findInteraction as ReturnType<typeof mock>).mockImplementation(async () =>
      makeInteraction({ is_reported: false }),
    );
    const service = new ChatService(repo, mockLLM);
    await service.report_interaction(
      "user-1",
      "interaction-1",
      AIReportReason.HARMFUL_CONTENT,
      "Some details",
    );
    expect(repo.updateInteraction).toHaveBeenCalledWith("interaction-1", {
      is_reported:    true,
      report_reason:  AIReportReason.HARMFUL_CONTENT,
      report_details: "Some details",
    });
  });

  it("sets report_details to null when not provided", async () => {
    const repo = makeMockRepo();
    (repo.findInteraction as ReturnType<typeof mock>).mockImplementation(async () =>
      makeInteraction({ is_reported: false }),
    );
    const service = new ChatService(repo, mockLLM);
    await service.report_interaction("user-1", "interaction-1", AIReportReason.OTHER);
    const args = (repo.updateInteraction as ReturnType<typeof mock>).mock.calls[0]![1];
    expect(args.report_details).toBeNull();
  });

  it("passes the correct interaction_id to updateInteraction", async () => {
    const repo = makeMockRepo();
    (repo.findInteraction as ReturnType<typeof mock>).mockImplementation(async () =>
      makeInteraction({ id: "i-42", is_reported: false }),
    );
    const service = new ChatService(repo, mockLLM);
    await service.report_interaction("user-1", "i-42", AIReportReason.NOT_HELPFUL);
    expect(repo.updateInteraction).toHaveBeenCalledWith("i-42", expect.any(Object));
  });
});
