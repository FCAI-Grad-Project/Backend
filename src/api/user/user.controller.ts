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
import * as allergiesDto from "../../models/DTOs/allergies.types"
import * as preferencesDto from "../../models/DTOs/preferences.types"




import { formatUserProfile } from "./user.helper";
import { resolveTxt } from "dns";
import { Severity } from "@prisma/client";
import { send } from "process";
import { stat } from "fs";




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

       return sendSuccess<settingsDto.SettingsResponse>({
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

export const getAllergies = async (req: AuthRequest, res: Response) => {
    const userId = req.user?.id;

    try{
        const allergies = await db.userAllergy.findMany({
            where: {user_id : userId},
             select: {allergy : true,
                severity:  true
             },
             
        })

        if(!allergies){
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: "no allergies were found"
            })
        }

       return sendSuccess<allergiesDto.ListAllergiesResponse>({
            res,
            data: {allergies: allergies},
            statusCode: StatusCodes.OK,
            message: "Allergies fetched successfully."
        })


    }

    catch(err){
        return sendError({
            res,
            statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
            errors: [err as Error]
        })

    }
}

export const addAllergies = async (req: AuthRequest, res: Response) => { 
    const userId = req.user!.id ; 
    const payload : allergiesDto.AddAllergyRequest = req.body;

    try{
        const allergy = await db.userAllergy.create({
            data: {
                user_id : userId,
                allergy_id : payload.allergy_id,
                severity : payload.severity as Severity
            },
            select:{allergy: true,
                severity: true
            }
        })
        
        return sendSuccess({
            res,
            statusCode: StatusCodes.OK,
            message: "Allergy added successfully.",
            data: allergy
        })

    }

    catch(err){
        return sendError({
            res,
            statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
            errors: [err as Error]
        })
    }
}

export const deleteAllergies = async (req: AuthRequest, res: Response) => {
    const allergyId = req.params.allergy_id
    const userId = req.user!.id 

    try{
         if (!allergyId || Array.isArray(allergyId)) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Invalid allergy ID",
      });
    }

        const allergy = await db.userAllergy.findUnique({
            where : {user_id_allergy_id : {user_id : userId, allergy_id: allergyId}}
        })

        
        if (!allergy ){
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: "No allergies were found to be deleted."
            })
        }

        await db.userAllergy.deleteMany({
            where: {
                user_id: userId,
                allergy_id: allergyId
            }
        })

        return sendSuccess<allergiesDto.RemoveAllergyResponse>({
            res,
            message: `${allergyId} was removed succesfully`, 
            statusCode: StatusCodes.OK
        })



    }
    catch(err){
        return sendError({
            res,
            statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
            errors: [err as Error]
        })
    }
}

export const getPreferences = async (req: AuthRequest, res: Response) =>{
    const userId = req.user!.id ;
    

    try{
        const preferences = await db.userIngredientPreference.findMany({
            where : {user_id : userId},
            select : { ingredient : { select :{id: true , name : true } },
                        is_disliked : true
        }
        
        
        })

          if(!preferences){
            return sendError({
                res,
                statusCode: StatusCodes.NOT_FOUND,
                message: "no preferences were found"
            })
        }


        return sendSuccess({
            res,
            data : preferences,
            statusCode: StatusCodes.OK
        })
    }
    catch(err){
        return sendError({
            res,
            statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
            errors: [err as Error]
        })
    }
}

export const addPreferences = async (req: AuthRequest, res: Response) => {
    const userId = req.user!.id ;
    const payload : preferencesDto.UpdatePreferenceRequest = req.body 

    try{


        const preference = await db.userIngredientPreference.create({
            data: {
                user_id : userId,
                ingredient_id : payload.ingredient_id,
                is_disliked : payload.is_disliked
            },
            select: {ingredient_id : true, 
                is_disliked: true

            }
        })

        // console.log(payload.ingredient_id);
        // console.log(payload.is_disliked);

        return sendSuccess({
            res,
            data: preference,
            statusCode: StatusCodes.OK,
            message: "Prefrence added successfully."
        })
    }
    catch(err){
        return sendError({
            res,
            statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
            errors: [err as Error]
        })
    }
}

export const deletePreferences = async (req : AuthRequest, res: Response) => {
    const userId = req.user!.id  
    const ingredientId = req.params.ingredient_id
    

    try{
         if (!ingredientId || Array.isArray(ingredientId)) {
      return sendError({
        res,
        statusCode: StatusCodes.BAD_REQUEST,
        message: "Invalid ingredient ID",
      });
    }

        const preferences = await db.userIngredientPreference.findUnique({
            where : {user_id_ingredient_id : {user_id : userId , ingredient_id : ingredientId}}
        })

        await db.userIngredientPreference.deleteMany({
            where: {ingredient_id : ingredientId , user_id : userId}
        })

        return sendSuccess<preferencesDto.RemovePreferenceResponse>({
            res,
            statusCode: StatusCodes.OK,
            message: "Ingredient was successfully removed."
        })


    }

    catch(err){
        return sendError({
            res,
            statusCode: StatusCodes.INTERNAL_SERVER_ERROR,
            errors: [err as Error]
        })
    }
}