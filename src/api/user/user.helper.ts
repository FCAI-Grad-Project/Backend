import type { Prisma, User } from "@prisma/client";
import * as userDto from "../../models/DTOs/index";
import { getPresignedUrl, USER_BUCKET } from "../../lib/s3";


type UserWithProfile = Prisma.UserGetPayload<{
  include: { profile: true };
}>;

// type profile = Prisma.UserProfileGetPayload<{}>;

function calculateAge(dateOfBirth: string | Date): number {
  const dob = new Date(dateOfBirth);
  const today = new Date();

  let age = today.getFullYear() - dob.getFullYear();

  const hasHadBirthdayThisYear =
    today.getMonth() > dob.getMonth() ||
    (today.getMonth() === dob.getMonth() && today.getDate() >= dob.getDate());

  if (!hasHadBirthdayThisYear) {
    age--;
  }

  return age;
}

export const formatUserProfile = async (user: UserWithProfile): Promise<userDto.UserProfileResponse> => {
  if (!user.profile) {
    throw new Error("User profile not found");
  }
  return {
    id: user.id,
    email: user.email,
    profile: {
      name: user.profile.name,
      image_url: user.profile.image_key
        ? await getPresignedUrl(user.profile.image_key, USER_BUCKET)
        : null,
      gender: user.profile.gender,
      date_of_birth: user.profile.date_of_birth.toISOString().split("T")[0] ?? "",
      age: calculateAge(user.profile.date_of_birth),
      height: user.profile.height,
      weight: user.profile.weight,
      waist_cm: user.profile.waist_cm,
      activity_level: user.profile.activity_level,
      progress_pace: user.profile.progress_pace,
      cooking_skill: user.profile.cooking_skill,
      body_type: user.profile.body_type,
      time_zone: user.profile.time_zone,
    },
  };
}

