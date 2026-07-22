export interface IApiResponse<T = unknown> {
  success: boolean;
  data?: T;
  message?: string;
}

export interface IApiError {
  success: false;
  statusCode: number;
  message: string;
  errors?: Record<string, string[]>;
}

export interface IPaginatedResponse<T> {
  data: T[];
  cursor: string | null;
  hasMore: boolean;
  total?: number;
}
