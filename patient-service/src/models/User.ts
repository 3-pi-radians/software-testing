import { DataTypes, Model, Optional } from "sequelize";
import { sequelize } from "../config/db";

export type Role = "ADMIN" | "STAFF";

interface UserAttributes {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  createdAt?: Date;
}

type UserCreationAttributes = Optional<UserAttributes, "id" | "createdAt">;

export class User
  extends Model<UserAttributes, UserCreationAttributes>
  implements UserAttributes
{
  declare id: number;
  declare name: string;
  declare email: string;
  declare passwordHash: string;
  declare role: Role;
  declare createdAt: Date;

  toPublicJSON() {
    return { id: this.id, name: this.name, email: this.email, role: this.role };
  }
}

User.init(
  {
    id: { type: DataTypes.BIGINT, autoIncrement: true, primaryKey: true },
    name: { type: DataTypes.STRING(100), allowNull: false },
    email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
    passwordHash: { type: DataTypes.STRING(100), allowNull: false, field: "password_hash" },
    role: { type: DataTypes.ENUM("ADMIN", "STAFF"), allowNull: false, defaultValue: "STAFF" },
    createdAt: { type: DataTypes.DATE, field: "created_at", defaultValue: DataTypes.NOW },
  },
  {
    sequelize,
    tableName: "users",
    timestamps: false,
  }
);
