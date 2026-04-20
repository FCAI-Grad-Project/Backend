import type { Request, Response } from "express";
import bcrypt from "bcrypt";
import jwt, { type SignOptions } from "jsonwebtoken";
import crypto from "crypto";
import { env } from "../../config/env";
import type { AuthRequest } from "../../middleware/auth.middleware";
import { db } from "../../lib/db";
import { sendError, sendSuccess } from "../../utils/send_response";
import { StatusCodes } from "http-status-codes";
import logger from "../../utils/logger";
import * as userDto from "../../models/DTOs/index"  ;
import * as profileDto from "../../models/DTOs/profile.types"
import * as settingsDto from "../../models/DTOs/settings.types"


import { formatUserProfile } from "./user.helper";




export const getUser = async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id ;
    // console.log(userId);

    try{
        const user = await db.user.findUnique({
            where: {id : userId},
            include: {profile: true}
        });

        if(!user){
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: `user with id ${userId} not found.`
            })
        }
        const fullUser =  formatUserProfile(user);

        return sendSuccess<userDto.UserProfileResponse>({
            res,
            data: fullUser,
            message: "User fetched successfully.",
            statusCode: StatusCodes.OK,
        })

    }

    catch (err) {
    return sendError({
      res,
      statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      errors: [err as Error],
    });
  }

}

export const updateProfile = async (req: AuthRequest, res: Response)=> {
    const userId = req.user?.id;
    const payload : profileDto.UpdateProfileRequest = req.body;

    try{
        const existing = await db.user.findUnique({
            where : {id : userId}
        })

        if (!existing){
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: `user with id ${userId} not found.`
            })
        }

        const updatedData : any = {}

        if(payload.activity_level !== undefined) updatedData.activity_level = payload.activity_level
        if(payload.cooking_skill !== undefined) updatedData.cooking_skill = payload.cooking_skill
        if(payload.date_of_birth !== undefined) updatedData.date_of_birth = new Date(payload.date_of_birth)
        if(payload.gender !== undefined) updatedData.gender = payload.gender
        if(payload.height !== undefined) updatedData.height = payload.height
        if(payload.name !== undefined) updatedData.name = payload.name
        if(payload.progress_pace !== undefined) updatedData.progress_pace = payload.progress_pace
        if(payload.time_zone !== undefined) updatedData.time_zone = payload.time_zone
        if(payload.weight !== undefined) updatedData.weight = payload.weight

        const updatedProfile = await db.userProfile.update({
            where : {user_id : userId},
            data: updatedData
        })

        return sendSuccess<profileDto.UpdateProfileResponse>({
            res,
            data:{ profile: updatedProfile },
            statusCode: StatusCodes.OK,
            message: "Profile fields updated successfully."
        })


    }
    catch (err) {
    //logger.error("update profile error:", err);
    return sendError({
      res,
      statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      errors: [err as Error],
    });
  }
}

export const getSettings = async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;

    try{
        const settings = await db.userSettings.findUnique({
            where : {user_id : userId}
        })

        if(!settings){
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: "user not found"
            })
        }

        sendSuccess<settingsDto.SettingsResponse>({
            res,
            data: settings,
            statusCode: StatusCodes.OK,
            message: "Settings fetched successfully."
        })


    }
    catch (err) {
    return sendError({
      res,
      statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
      errors: [err as Error],
    });
  }
}