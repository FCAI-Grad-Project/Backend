export interface IAPIResponse<T> {
  success: boolean;
  statusCode: number;
  data?: T | null;
  message?: string;
  timestamp: string;
}

export interface IErrorResponse extends IAPIResponse<never> {
  success: false;
  errors?: Error[];
}

interface ResponseParams<T> {
  statusCode: number;
  message?: string;
  data?: T;
  errors?: Error[];
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export const successResponse = <T>({
  statusCode = 200,
  data,
  message,
}: ResponseParams<T>): IAPIResponse<T> => ({
  success: true,
  statusCode: statusCode,
  data: data,
  message: message,
  timestamp: new Date().toISOString(),
});

export const errorResponse = <T>({
  statusCode = 500,
  message,
  errors,
}: ResponseParams<T>): IErrorResponse => {
  return {
    success: false,
    statusCode: statusCode,
    message: message,
    errors: errors,
    timestamp: new Date().toISOString(),
  };
};
