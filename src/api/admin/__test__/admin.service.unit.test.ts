import { describe, it, expect, mock } from "bun:test";
import { AdminService } from "../admin.service";
import { AccountStatus, Role } from "../../../models/enums";
import type { IAdminRepository } from "../../../repositories/interfaces/IAdminRepository";
import type { IEmailSender } from "../../../interfaces/IEmailSender";
import type { INotificationService } from "../../../interfaces/INotificationService";

// --- Helpers ---------------------------------------------------------------

function makeRepo(): IAdminRepository {
  return {
    findUsers:               mock(async () => []),
    countUsers:              mock(async () => 0),
    findUserById:            mock(async () => null),
    findUserEmail:           mock(async () => ({ email: "user@example.com" })),
    updateUserStatus:        mock(async () => ({})),
    updateUserRole:          mock(async () => ({})),
    deleteUser:              mock(async () => undefined),
    findUserSessions:        mock(async () => []),
    deleteUserSessions:      mock(async () => ({ count: 1 })),
    findMeals:               mock(async () => []),
    countMeals:              mock(async () => 0),
    findMealById:            mock(async () => null),
    findPendingPublicRequest: mock(async () => null),
    approveMeal:             mock(async () => ({})),
    findMealReports:         mock(async () => []),
    countMealReports:        mock(async () => 0),
    findReport:              mock(async () => null),
    deleteReport:            mock(async () => undefined),
    findIngredientTypes:     mock(async () => []),
    countIngredientTypes:    mock(async () => 0),
    findIngredientTypeById:  mock(async () => null),
    createIngredientType:    mock(async () => ({})),
    updateIngredientType:    mock(async () => ({})),
    deleteIngredientType:    mock(async () => undefined),
    findAllergies:           mock(async () => []),
    countAllergies:          mock(async () => 0),
    findAllergyById:         mock(async () => null),
    createAllergy:           mock(async () => ({})),
    updateAllergy:           mock(async () => ({})),
    deleteAllergy:           mock(async () => undefined),
    findAIInteractions:      mock(async () => []),
    countAIInteractions:     mock(async () => 0),
    getUserGrowth:           mock(async () => []),
    getMealTypeDistribution: mock(async () => []),
    findUserCreatedAt:       mock(async () => null),
    getUserStatCounts:       mock(async () => ({})),
    findUserMealReports:     mock(async () => []),
    countUserMealReports:    mock(async () => 0),
    findUserAIReports:       mock(async () => []),
    countUserAIReports:      mock(async () => 0),
    countIngredients:        mock(async () => 0),
    countDailyLogs:          mock(async () => 0),
    countChatSessions:       mock(async () => 0),
    findMealDetail:          mock(async () => null),
    findUserByEmail:         mock(async () => null),
    createUser:              mock(async () => ({})),
    findMealForDelete:       mock(async () => null),
    deleteMeal:              mock(async () => undefined),
    resolveReport:           mock(async () => undefined),
    getDailyActive:          mock(async () => []),
    getPublicMealsCreated:   mock(async () => []),
    getTopReportedMeals:     mock(async () => []),
    createAuditLog:          mock(async () => undefined),
    findAuditLogs:           mock(async () => []),
    countAuditLogs:          mock(async () => 0),
    createEmailHistory:      mock(async () => undefined),
    findEmailHistory:        mock(async () => []),
    countEmailHistory:       mock(async () => 0),
  } as unknown as IAdminRepository;
}

const mockEmail: IEmailSender = mock(async () => undefined);
const mockNotifications: INotificationService = {
  send_notification: mock(async () => undefined),
} as any;
const mockStorage = { delete: mock(async () => undefined) } as any;
const actor = { admin_id: "admin-1" };

function makeService(repo: IAdminRepository, incrementTokenVersion = mock(async () => undefined)) {
  return new AdminService(repo, mockEmail, mockNotifications, incrementTokenVersion, mockStorage);
}

// --- update_user_role ------------------------------------------------------

describe("AdminService.update_user_role", () => {
  it("calls incrementTokenVersion after changing the role", async () => {
    const repo = makeRepo();
    const incrementTokenVersion = mock(async () => undefined);
    const svc = makeService(repo, incrementTokenVersion);

    await svc.update_user_role("user-2", Role.USER, actor);

    expect(repo.updateUserRole).toHaveBeenCalledWith("user-2", Role.USER);
    expect(incrementTokenVersion).toHaveBeenCalledWith("user-2");
  });

  it("does not call incrementTokenVersion if user is not found", async () => {
    const repo = makeRepo();
    (repo.findUserEmail as ReturnType<typeof mock>).mockImplementation(async () => null);
    const incrementTokenVersion = mock(async () => undefined);
    const svc = makeService(repo, incrementTokenVersion);

    await expect(svc.update_user_role("ghost", Role.USER, actor)).rejects.toThrow();
    expect(incrementTokenVersion).not.toHaveBeenCalled();
  });

  it("throws when admin tries to change their own role", async () => {
    const svc = makeService(makeRepo());
    await expect(
      svc.update_user_role("same-id", Role.USER, { admin_id: "same-id" }),
    ).rejects.toThrow("Cannot change your own role");
  });
});

// --- update_user_status ----------------------------------------------------

describe("AdminService.update_user_status", () => {
  it("calls incrementTokenVersion when suspending a user", async () => {
    const repo = makeRepo();
    const incrementTokenVersion = mock(async () => undefined);
    const svc = makeService(repo, incrementTokenVersion);

    await svc.update_user_status("user-2", AccountStatus.SUSPENDED, actor);

    expect(repo.updateUserStatus).toHaveBeenCalledWith("user-2", AccountStatus.SUSPENDED);
    expect(incrementTokenVersion).toHaveBeenCalledWith("user-2");
  });

  it("does NOT call incrementTokenVersion when activating a user", async () => {
    const repo = makeRepo();
    const incrementTokenVersion = mock(async () => undefined);
    const svc = makeService(repo, incrementTokenVersion);

    await svc.update_user_status("user-2", AccountStatus.ACTIVE, actor);

    expect(repo.updateUserStatus).toHaveBeenCalledWith("user-2", AccountStatus.ACTIVE);
    expect(incrementTokenVersion).not.toHaveBeenCalled();
  });

  it("does NOT call incrementTokenVersion when setting PENDING_VERIFICATION", async () => {
    const repo = makeRepo();
    const incrementTokenVersion = mock(async () => undefined);
    const svc = makeService(repo, incrementTokenVersion);

    await svc.update_user_status("user-2", AccountStatus.PENDING_VERIFICATION, actor);

    expect(incrementTokenVersion).not.toHaveBeenCalled();
  });
});

// --- revoke_user_sessions -------------------------------------------------

describe("AdminService.revoke_user_sessions", () => {
  it("calls incrementTokenVersion after revoking sessions", async () => {
    const repo = makeRepo();
    const incrementTokenVersion = mock(async () => undefined);
    const svc = makeService(repo, incrementTokenVersion);

    const result = await svc.revoke_user_sessions("user-2");

    expect(repo.deleteUserSessions).toHaveBeenCalledWith("user-2");
    expect(incrementTokenVersion).toHaveBeenCalledWith("user-2");
    expect(result).toEqual({ revoked: 1 });
  });

  it("does not call incrementTokenVersion if user is not found", async () => {
    const repo = makeRepo();
    (repo.findUserEmail as ReturnType<typeof mock>).mockImplementation(async () => null);
    const incrementTokenVersion = mock(async () => undefined);
    const svc = makeService(repo, incrementTokenVersion);

    await expect(svc.revoke_user_sessions("ghost")).rejects.toThrow();
    expect(incrementTokenVersion).not.toHaveBeenCalled();
  });
});
