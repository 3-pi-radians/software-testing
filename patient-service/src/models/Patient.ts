import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/db";

interface PatientAttributes {
  id: number;
  name: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
}

type PatientCreationAttributes = Optional<PatientAttributes, "id">;

export class Patient
  extends Model<PatientAttributes, PatientCreationAttributes>
  implements PatientAttributes
{
  declare id: number;
  declare name: string | null;
  declare email: string | null;
  declare phone: string | null;
  declare address: string | null;
}

Patient.init(
  {
    id: {
      type: DataTypes.BIGINT,
      autoIncrement: true,
      primaryKey: true,
    },
    name: DataTypes.STRING,
    email: DataTypes.STRING,
    phone: DataTypes.STRING,
    address: DataTypes.STRING,
  },
  {
    sequelize,
    tableName: "patients",
    timestamps: false,
  }
);
