import { Router } from "express";
import { Patient } from "../models/Patient";
import { asyncHandler } from "../utils/asyncHandler";

export const patientRoutes = Router();

patientRoutes.post(
  "/",
  asyncHandler(async (req, res) => {
    const { name, email, phone, address } = req.body;
    const patient = await Patient.create({ name, email, phone, address });
    res.json(patient);
  })
);

patientRoutes.get(
  "/",
  asyncHandler(async (_req, res) => {
    const patients = await Patient.findAll();
    res.json(patients);
  })
);

patientRoutes.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const patient = await Patient.findByPk(req.params.id);
    if (!patient) {
      res.status(500).json({ error: "Patient not found" });
      return;
    }
    res.json(patient);
  })
);

patientRoutes.put(
  "/:id",
  asyncHandler(async (req, res) => {
    const patient = await Patient.findByPk(req.params.id);
    if (!patient) {
      res.status(500).json({ error: "Patient not found" });
      return;
    }
    const { name, email, phone, address } = req.body;
    await patient.update({ name, email, phone, address });
    res.json(patient);
  })
);

patientRoutes.delete(
  "/:id",
  asyncHandler(async (req, res) => {
    await Patient.destroy({ where: { id: req.params.id } });
    res.send("Patient deleted successfully!");
  })
);
