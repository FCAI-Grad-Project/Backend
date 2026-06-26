import { z } from "zod";

// Mirrors DeviceService.registerToken (token + platform required,
// platform ∈ android | ios | web).
export const RegisterTokenSchema = z.object({
  token: z.string().min(1),
  platform: z.enum(["android", "ios", "web"]),
});
export type RegisterTokenType = z.infer<typeof RegisterTokenSchema>;

export const RemoveTokenSchema = z.object({
  token: z.string().min(1),
});
export type RemoveTokenType = z.infer<typeof RemoveTokenSchema>;
