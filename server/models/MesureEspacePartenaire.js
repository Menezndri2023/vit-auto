import mongoose from "mongoose";

// Mesure d'usage des espaces partenaire (programme de consolidation, étape 5,
// 2026-12-09). Avant de réunir ou de masquer quoi que ce soit dans « Mon
// espace », l'Espace Pro et les Outils avancés, on compte ce qui est ouvert.
//
// Une ligne par jour × espace × rubrique : un compteur d'ouvertures et
// l'empreinte (non réversible) des partenaires distincts — jamais leur
// identifiant, leur nom ni leur adresse.
const mesureEspacePartenaireSchema = new mongoose.Schema({
  jour:       { type: String, required: true },   // « AAAA-MM-JJ » (UTC)
  espace:     { type: String, required: true },
  rubrique:   { type: String, required: true },
  ouvertures: { type: Number, default: 0 },
  empreintes: { type: [String], default: [] },
}, { timestamps: false, versionKey: false });

mesureEspacePartenaireSchema.index({ jour: 1, espace: 1, rubrique: 1 }, { unique: true });

const MesureEspacePartenaire = mongoose.models.MesureEspacePartenaire
  || mongoose.model("MesureEspacePartenaire", mesureEspacePartenaireSchema);

export default MesureEspacePartenaire;
