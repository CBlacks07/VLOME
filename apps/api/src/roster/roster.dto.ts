import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RosterPlayerDto {
  @IsString() @MaxLength(80) name!: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsString() clubId?: string;
  @IsOptional() @IsString() @MaxLength(120) fullName?: string;
}

export class ClubDto {
  @IsString() @MaxLength(80) name!: string;
  @IsOptional() @IsString() @MaxLength(80) city?: string;
  @IsOptional() @IsString() logoUrl?: string;
}

export class GameDto {
  @IsString() @MaxLength(80) name!: string;
  @IsOptional() @IsString() @MaxLength(300) imageUrl?: string;
}
