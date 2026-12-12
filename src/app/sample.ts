/**
 * A short, original sample "textbook" used for the demo project. It goes through the
 * same engine as a real PDF, just without the PDF reading step.
 */
import type { ExtractedDoc, Line } from '../engine/types';

export const SAMPLE_NAME = 'Cell biology (sample)';

const TEXT = `
# Chapter 1 Cells and transport
## 1.1 The cell
A cell is the smallest unit of life that can carry out all the processes of a living organism.
Every cell is surrounded by a cell membrane. The cell membrane is a thin, flexible barrier that controls which substances enter and leave the cell.
The cell membrane consists of a phospholipid bilayer and membrane proteins. Membrane proteins act as channels and carriers for larger molecules.
Inside the membrane is the cytoplasm. Cytoplasm is a jelly-like fluid where most chemical reactions in the cell take place.
Eukaryotic cells contain a nucleus. The nucleus is an organelle that contains the genetic material of the cell and controls its activities.
Organelles are specialised structures inside a cell that each carry out a particular job. Mitochondria are organelles that release energy through aerobic respiration.
Ribosomes are organelles where proteins are made. Plant cells also contain chloroplasts and a cell wall.
Chloroplasts are organelles that absorb light energy for photosynthesis. The cell wall is made of cellulose and gives plant cells extra support.
Prokaryotic cells, such as bacteria, have no nucleus. Unlike eukaryotic cells, prokaryotic cells keep their DNA in a single loop in the cytoplasm.

Robert Hooke first described cells in 1665, after looking at thin slices of cork. Most animal cells are between 10 and 30 micrometres across.
Magnification = image size ÷ actual size.

## 1.2 Moving substances in and out
Diffusion is defined as the net movement of particles from an area of higher concentration to an area of lower concentration.
Diffusion is a passive process, which means it does not require energy from the cell. The steeper the concentration gradient, the faster diffusion happens.
A concentration gradient is the difference in concentration between two areas.
Osmosis is a type of diffusion in which water molecules move across a partially permeable membrane.
Osmosis requires a partially permeable membrane. A partially permeable membrane lets small molecules such as water through but stops larger molecules.
Active transport refers to the movement of particles against a concentration gradient using energy from respiration.
Active transport requires ATP. Unlike diffusion, active transport moves substances from a lower concentration to a higher concentration.
Root hair cells use active transport to absorb mineral ions from the soil.

# Chapter 2 Enzymes and energy
## 2.1 Enzymes
An enzyme is a biological catalyst that speeds up a chemical reaction without being used up.
A catalyst is a substance that increases the rate of a reaction without being changed itself.
Enzymes are proteins. Each enzyme has an active site with a specific shape.
The active site is the region of an enzyme where the substrate binds. The substrate is the molecule that an enzyme acts on.
The lock and key model explains why each enzyme only works on one substrate.
High temperature causes denaturation. Denaturation is the permanent change in the shape of the active site, so the substrate no longer fits.
Enzyme activity depends on temperature and pH. Amylase is an enzyme that breaks down starch into sugars.
Types of enzyme include amylase, protease and lipase. Protease breaks down proteins into amino acids, while lipase breaks down lipids into fatty acids and glycerol.

## 2.2 Respiration
Respiration is defined as the chemical process that releases energy from glucose in every living cell.
Respiration produces ATP. Adenosine triphosphate (ATP) is the molecule that carries energy to the parts of the cell that need it.
Types of respiration include aerobic respiration and anaerobic respiration.
Aerobic respiration requires oxygen and produces carbon dioxide and water.
Aerobic respiration takes place in the mitochondria.
Anaerobic respiration happens when there is not enough oxygen. In muscles, anaerobic respiration produces lactic acid.
In yeast, anaerobic respiration is called fermentation. Fermentation produces ethanol and carbon dioxide.
Lactic acid causes muscle fatigue. The extra oxygen needed to break down lactic acid after exercise is called the oxygen debt.

## 2.3 Photosynthesis
Photosynthesis refers to the process by which green plants and algae make glucose from carbon dioxide and water using light energy.
Photosynthesis takes place in the chloroplasts. Chlorophyll is a green pigment that absorbs light energy.
The word equation for photosynthesis is carbon dioxide + water → glucose + oxygen.
Photosynthesis requires carbon dioxide, water and light energy. Photosynthesis produces glucose and oxygen.
The rate of photosynthesis depends on light intensity, carbon dioxide concentration and temperature.
A limiting factor is anything that limits the rate of a reaction when it is in short supply.
Glucose made in photosynthesis is used in respiration, or stored as starch.
Stomata are tiny pores on the underside of a leaf that let carbon dioxide diffuse in and oxygen diffuse out.
The loss of water vapour from the leaves of a plant is called transpiration. Transpiration pulls water up through the xylem.
Xylem is a tissue that carries water and mineral ions from the roots to the leaves. Phloem is a tissue that carries dissolved sugars around the plant.

# Chapter 3 Inheritance
## 3.1 DNA and genes
Deoxyribonucleic acid (DNA) is the molecule that carries the genetic code of an organism.
DNA consists of two strands twisted into a double helix. Each strand is made up of nucleotides.
A gene is a short section of DNA that codes for a particular protein.
Genes are part of chromosomes. A chromosome is a long, coiled molecule of DNA found in the nucleus.
Human body cells contain 46 chromosomes arranged in 23 pairs.
An allele is a different version of the same gene. A dominant allele is always expressed, whereas a recessive allele is only expressed when two copies are present.
The genotype is the combination of alleles an organism has. The phenotype is the physical characteristic that results from the genotype.

## 3.2 Cell division and variation
Mitosis is a type of cell division that produces two genetically identical cells. Mitosis is used for growth and repair.
Meiosis is a type of cell division that produces four gametes, each with half the number of chromosomes.
Unlike mitosis, meiosis produces genetically different cells.
Gametes are sex cells, such as sperm and egg cells. At fertilisation, two gametes join to form a zygote.
A mutation is a random change in the DNA of a gene. Mutations cause variation, and some mutations lead to genetic disorders.
Variation is the differences between individuals of the same species. Variation leads to natural selection, because some differences help organisms survive.
Natural selection is the process by which organisms with useful characteristics are more likely to survive and reproduce.
Over many generations, natural selection leads to evolution. Evolution is the gradual change in the inherited characteristics of a population over time.
`;

/** Converts the sample text into the same line format the PDF reader produces. */
export function sampleDoc(): ExtractedDoc {
  const lines: Line[] = [];
  let y = 72;
  let page = 1;
  for (const raw of TEXT.trim().split('\n')) {
    const t = raw.trim();
    if (!t) continue;
    const h = t.match(/^(#+)\s+(.*)$/);
    if (h) {
      if (h[1].length === 1 && lines.length) {
        page++;
        y = 72;
      }
      lines.push({ text: h[2], page, x: 72, y, size: h[1].length === 1 ? 20 : 14, bold: true });
      y += h[1].length === 1 ? 34 : 24;
      continue;
    }
    // Wrap long paragraphs into ~90-character lines, like a real page.
    const words = t.split(' ');
    let cur = '';
    for (const w of words) {
      if ((cur + ' ' + w).length > 90 && cur) {
        lines.push({ text: cur, page, x: 72, y, size: 10.5, bold: false });
        y += 13;
        cur = w;
      } else cur = cur ? cur + ' ' + w : w;
    }
    if (cur) lines.push({ text: cur, page, x: 72, y, size: 10.5, bold: false });
    y += 22;
    if (y > 720) {
      page++;
      y = 72;
    }
  }
  return { docId: 'dsample', name: 'Cell biology sample.pdf', pageCount: page, lines, emptyPages: [], outline: [] };
}
