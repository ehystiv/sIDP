import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  EMAIL_MAX_LENGTH,
  NAME_MAX_LENGTH,
} from 'src/common/dto/validation.constants';

// Self-update DTO: intentionally excludes `username` and `password`.
// Username changes touch a unique identifier and password changes require
// re-authentication, so they are handled via dedicated flows.
export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'John Doe', maxLength: NAME_MAX_LENGTH })
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(NAME_MAX_LENGTH)
  name?: string;

  @ApiPropertyOptional({ example: 'john@example.com' })
  @IsOptional()
  @IsEmail()
  @MaxLength(EMAIL_MAX_LENGTH)
  email?: string;
}
