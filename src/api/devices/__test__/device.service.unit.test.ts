import { describe, it, expect, mock } from "bun:test";
import { DeviceService } from "../device.service";
import type { IDeviceRepository } from "../../../repositories/interfaces/IDeviceRepository";
import type { INotificationService } from "../../../interfaces/INotificationService";
import type { IEmailSender } from "../../../interfaces/IEmailSender";
import { AppError } from "../../../errors/app.error";

// ---------------------------------------------
// Mock helpers
// ---------------------------------------------

function makeMockRepo(): IDeviceRepository {
  return {
    upsertToken: mock(async () => undefined),
    deleteToken: mock(async () => undefined),
    getTokensByUserId: mock(async () => [] as string[]),
    deleteTokensForUser: mock(async () => undefined),
  };
}

function makeMockNotifications(): INotificationService {
  return {
    publish_reminder_preferences: mock(async () => undefined),
    send_notification:            mock(async () => undefined),
  };
}

const mockEmail: IEmailSender = mock(async () => undefined);

function makeService(
  repoOverrides?: Partial<IDeviceRepository>,
  notifOverrides?: Partial<INotificationService>,
) {
  const repo  = { ...makeMockRepo(),          ...repoOverrides };
  const notif = { ...makeMockNotifications(), ...notifOverrides };
  return { service: new DeviceService(repo, notif, mockEmail), repo, notif };
}

// ---------------------------------------------
// registerToken
// ---------------------------------------------

describe("DeviceService.registerToken", () => {
  it("throws 400 when token is empty string", async () => {
    const { service } = makeService();
    await expect(service.registerToken("user-1", "", "android")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("throws 400 when platform is empty string", async () => {
    const { service } = makeService();
    await expect(service.registerToken("user-1", "tok123", "")).rejects.toMatchObject({
      statusCode: 400,
    });
  });

  it("throws 400 for an unsupported platform", async () => {
    const { service } = makeService();
    await expect(
      service.registerToken("user-1", "tok123", "blackberry"),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it.each(["android", "ios", "web"] as const)(
    "accepts platform '%s' and calls upsertToken",
    async (platform) => {
      const repo = makeMockRepo();
      const service = new DeviceService(repo, makeMockNotifications(), mockEmail);
      await service.registerToken("user-1", "tok-abc", platform);
      expect(repo.upsertToken).toHaveBeenCalledWith("user-1", "tok-abc", platform);
    },
  );

  it("passes correct user_id and token to the repository", async () => {
    const { service, repo } = makeService();
    await service.registerToken("uid-99", "device-token-xyz", "ios");
    expect(repo.upsertToken).toHaveBeenCalledWith("uid-99", "device-token-xyz", "ios");
  });
});

// ---------------------------------------------
// removeToken
// ---------------------------------------------

describe("DeviceService.removeToken", () => {
  it("throws 400 when token is empty string", async () => {
    const { service } = makeService();
    await expect(service.removeToken("user-1", "")).rejects.toMatchObject({ statusCode: 400 });
  });

  it("calls deleteToken with correct user_id and token", async () => {
    const { service, repo } = makeService();
    await service.removeToken("user-42", "my-token");
    expect(repo.deleteToken).toHaveBeenCalledWith("user-42", "my-token");
  });

  it("does not throw on successful removal", async () => {
    const { service } = makeService();
    await expect(service.removeToken("user-1", "valid-token")).resolves.toBeUndefined();
  });
});

// ---------------------------------------------
// getUserTokens
// ---------------------------------------------

describe("DeviceService.getUserTokens", () => {
  it("throws 400 when user_id is empty string", async () => {
    const { service } = makeService();
    await expect(service.getUserTokens("")).rejects.toMatchObject({ statusCode: 400 });
  });

  it("returns the tokens from the repository", async () => {
    const tokens = ["tok-a", "tok-b"];
    const { service, repo } = makeService({
      getTokensByUserId: mock(async () => tokens),
    });
    await expect(service.getUserTokens("user-7")).resolves.toEqual(tokens);
    expect(repo.getTokensByUserId).toHaveBeenCalledWith("user-7");
  });
});

// ---------------------------------------------
// removeStaleTokens
// ---------------------------------------------

describe("DeviceService.removeStaleTokens", () => {
  it("throws 400 when user_id is empty string", async () => {
    const { service } = makeService();
    await expect(service.removeStaleTokens("", ["tok"])).rejects.toMatchObject({ statusCode: 400 });
  });

  it("throws 400 when tokens is an empty array", async () => {
    const { service } = makeService();
    await expect(service.removeStaleTokens("user-1", [])).rejects.toMatchObject({ statusCode: 400 });
  });

  it("throws 400 when tokens is not an array", async () => {
    const { service } = makeService();
    await expect(
      service.removeStaleTokens("user-1", "not-an-array" as unknown as string[]),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("throws 400 when tokens contains a non-string entry", async () => {
    const { service } = makeService();
    await expect(
      service.removeStaleTokens("user-1", ["ok", 5 as unknown as string]),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it("delegates to deleteTokensForUser with user_id and tokens", async () => {
    const { service, repo } = makeService();
    await service.removeStaleTokens("user-9", ["stale-1", "stale-2"]);
    expect(repo.deleteTokensForUser).toHaveBeenCalledWith("user-9", ["stale-1", "stale-2"]);
  });
});

// ---------------------------------------------
// sendDebugNotification
// ---------------------------------------------

describe("DeviceService.sendDebugNotification", () => {
  it("delegates to notifications.send_notification", async () => {
    const { service, notif } = makeService();
    await service.sendDebugNotification("user-1", "Hello", "World");
    expect(notif.send_notification).toHaveBeenCalledWith("user-1", "Hello", "World", {});
  });

  it("passes custom data when provided", async () => {
    const { service, notif } = makeService();
    const data = { key: "value" };
    await service.sendDebugNotification("user-1", "Title", "Body", data);
    expect(notif.send_notification).toHaveBeenCalledWith("user-1", "Title", "Body", data);
  });

  it("defaults data to empty object when not provided", async () => {
    const { service, notif } = makeService();
    await service.sendDebugNotification("user-1", "T", "B");
    const callArgs = (notif.send_notification as ReturnType<typeof mock>).mock.calls[0]!;
    expect(callArgs[3]).toEqual({});
  });
});

// ---------------------------------------------
// sendDebugEmail
// ---------------------------------------------

describe("DeviceService.sendDebugEmail", () => {
  it("sends an email to the provided address", async () => {
    const emailSpy: IEmailSender = mock(async () => undefined);
    const service = new DeviceService(makeMockRepo(), makeMockNotifications(), emailSpy);
    await service.sendDebugEmail("target@example.com");
    expect(emailSpy).toHaveBeenCalledTimes(1);
    const opts = (emailSpy as ReturnType<typeof mock>).mock.calls[0]![0];
    expect(opts.to).toBe("target@example.com");
  });

  it("includes a subject in the email", async () => {
    const emailSpy: IEmailSender = mock(async () => undefined);
    const service = new DeviceService(makeMockRepo(), makeMockNotifications(), emailSpy);
    await service.sendDebugEmail("a@b.com");
    const opts = (emailSpy as ReturnType<typeof mock>).mock.calls[0]![0];
    expect(opts.subject).toBeTruthy();
  });
});
