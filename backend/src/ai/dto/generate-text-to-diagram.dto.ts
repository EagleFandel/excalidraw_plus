import { ApiProperty } from "@nestjs/swagger";
import { IsString, MaxLength } from "class-validator";

export class GenerateTextToDiagramDto {
  @ApiProperty({ example: "Draw an architecture diagram with API gateway and two services." })
  @IsString() @MaxLength(10_000)
  prompt!: string;
}
