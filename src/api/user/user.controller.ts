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
import { formatUserProfile } from "./user.helper";




export const getUser = async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id ;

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
        const fullUser = await formatUserProfile(user);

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