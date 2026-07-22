import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class PresignUploadDto {
  @IsString()
  @MaxLength(255)
  fileName: string;

  @IsString()
  @MaxLength(120)
  contentType: string;

  @IsInt()
  @Min(1)
  size: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20000)
  width?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20000)
  height?: number;
}
