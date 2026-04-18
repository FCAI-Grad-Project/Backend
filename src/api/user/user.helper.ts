import type { Prisma, User } from "@prisma/client";
import * as userDto from "../../models/DTOs/index";


type UserWithProfile = Prisma.UserGetPayload<{
  include: { profile: true };
}>;

export const formatUserProfile = (user : UserWithProfile): userDto.UserProfileResponse => {
     if (!user.profile) {
    throw new Error("User profile not found");
  }
    return {
    id: user.id,
    email: user.email,
    profile: {
      name: user.profile.name,
      gender: user.profile.gender,
      age: user.profile.age,
      height: user.profile.height,
      weight: user.profile.weight,
      activity_level: user.profile.activity_level,
      progress_pace: user.profile.progress_pace,
      cooking_skill: user.profile.cooking_skill,
      time_zone: user.profile.time_zone,
    },
  };
}