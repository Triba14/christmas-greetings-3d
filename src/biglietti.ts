/**
 * ============================================================================
 *  BIGLIETTI DI NATALE — Configurazione e Dediche
 * ============================================================================
 */

export type SimboloOrnamento = "stella" | "pino" | "fiocco" | "luna";
export type ColoreSigillo =
  | "bordeaux"
  | "blu"
  | "oro"
  | "prugna"
  | "bosco"
  | "rame"
  | "ottanio"
  | "rosa";

export interface BigliettoFamiglia {
  id: string;
  nome: string;
  iniziale: string;
  simbolo: SimboloOrnamento;
  sigillo: ColoreSigillo;
  saluto: string;
  messaggio: string;
  ps?: string;
}

export interface NataleConfig {
  titolo: string;
  sottotitolo: string;
  data: string;
  firma: string;
  suoniAttiviDefault: boolean;
  BIGLIETTI: BigliettoFamiglia[];
}

export const NATALE_CONFIG: NataleConfig = {
  titolo: "Buon Natale",
  sottotitolo: "Ruota o zooma l'albero e tocca il tuo nome",
  data: "Vigilia di Natale · 2026",
  firma: "Con affetto, Giuseppe",
  suoniAttiviDefault: true,

  BIGLIETTI: [
    {
      id: "mamma",
      nome: "Mamma",
      iniziale: "M",
      simbolo: "stella",
      sigillo: "bordeaux",
      saluto: "Cara Mamma,",
      messaggio:
        "A Natale sembra sempre che tutto funzioni da solo per magia, ma lo sappiamo tutti che dietro c'è una sola regista che tiene in piedi la baracca.\n\nAlmeno per due giorni stacca pure tu e lascia fare agli altri. Buon Natale!",
      ps: "Niente pacchetti materiali quest'anno: l'intelligenza artificiale mi ha assicurato che la mia affascinante presenza basta e avanza (e guai a smentirla)!",
    },
    {
      id: "papa",
      nome: "Papà",
      iniziale: "P",
      simbolo: "pino",
      sigillo: "blu",
      saluto: "Caro Papà,",
      messaggio:
        "Con te non servono grandi discorsi, si va dritti al punto.\n\nBuon Natale Pa'! Tieni duro con Gianfranco che in questo fine anno rompe le scatole a lavoro, ma almeno a Natale stacca un po' la testa!",
      ps: "Niente regali materiali quest'anno: almeno su questo non possiamo litigare. Tanto lo sappiamo che discutiamo sempre, ma alla fine ci vogliamo bene lo stesso!",
    },
    {
      id: "nonnarosetta",
      nome: "Nonna Rosetta",
      iniziale: "R",
      simbolo: "fiocco",
      sigillo: "oro",
      saluto: "Cara Nonna Rosetta,",
      messaggio:
        "Durante l'anno ognuno corre per i fatti suoi, ma a Natale alla fine ci si ritrova sempre tutti attorno allo stesso tavolo.\n\nBuon Natale Nonna, goditi la serata e tutta la banda riunita!",
      ps: "Per quest'anno niente pacchetti da scartare, ma prometto ufficialmente di fare il bis (e il tris) al cenone. Quello vale molto di più!",
    },
    {
      id: "ziaalessandra",
      nome: "Zia Alessandra",
      iniziale: "A",
      simbolo: "luna",
      sigillo: "prugna",
      saluto: "Cara Zia Alessandra,",
      messaggio:
        "Dopo un anno passato avanti e indietro sul traghetto per Malta tra imbarchi e stress, almeno a Natale resta sulla terraferma!\n\nLascia il lavoro al porto per qualche giorno e goditi un po' di tregua. Buon Natale zia!",
      ps: "Niente pacchi pesanti quest'anno: regalo 100% digitale, zero valigie e nessun imbarco da gestire!",
    },
    {
      id: "ziomaurizio",
      nome: "Zio Maurizio",
      iniziale: "M",
      simbolo: "stella",
      sigillo: "bosco",
      saluto: "Caro Zio Maurizio,",
      messaggio:
        "Anche se sei lontano a Milano e quest'anno non sei al tavolo con noi, la tecnologia almeno a qualcosa serve: accorciare i chilometri e farti arrivare gli auguri in tempo reale.\n\nBuon Natale zio, spero di rivederci presto qui giù e che il 2027 vada alla grande!",
      ps: "Niente pacchi col corriere: consegna diretta sul telefono fino a Milano, zero traffico in tangenziale e zero attese. Buon Natale zio, e restate sani!",
    },
    {
      id: "ziarossana",
      nome: "Zia Rossana",
      iniziale: "R",
      simbolo: "fiocco",
      sigillo: "rame",
      saluto: "Cara Zia Rossana,",
      messaggio:
        "Ti faccio tanti auguri di Buon Natale, zia! È sempre bello ritrovarsi tutti insieme in questi giorni, soprattutto quando tornano a casa anche Gaia e Niccolò.\n\nTi auguro delle feste piacevoli e un 2027 pieno di belle soddisfazioni, viaggi e bei momenti.",
      ps: "Niente pacchetti fisici quest'anno: tanto con lo shopping sei già avanti di almeno due stagioni, quindi ho preferito un pensiero digitale che non occupa spazio!",
    },
    {
      id: "ziogiovanni",
      nome: "Zio Giovanni",
      iniziale: "G",
      simbolo: "pino",
      sigillo: "blu",
      saluto: "Caro Zio Giovanni,",
      messaggio:
        "Dopo tutte le sere passate fino a tardi al mercato, a Natale la serranda resta giù e finalmente passi dall'altra parte del bancone: seduto comodo a tavola.\n\nBuon Natale zio, speriamo in un gran 2027... e che il Milan ci faccia arrabbiare un po' meno!",
      ps: "Niente regali materiali quest'anno: almeno questo è a km 0 e non occupa spazio in magazzino. Per i regali veri speriamo ci pensi il Milan!",
    },
    {
      id: "niccolo",
      nome: "Niccolò",
      iniziale: "N",
      simbolo: "stella",
      sigillo: "ottanio",
      saluto: "Caro Niccolò,",
      messaggio:
        "A Natale hai il permesso di chiudere i libri di psicologia e non analizzarci tutti a tavola, anche se qui in famiglia di casi studio ne avresti parecchi.\n\nBuon Natale! Goditi la pausa dai libri e teniamo duro col Milan pure nel 2027.",
      ps: "Niente regali materiali: prendilo come un esperimento psicologico sul distacco dagli oggetti... e comunque un po' di terapia ci serve già per seguire il Milan!",
    },
    {
      id: "gaia",
      nome: "Gaia",
      iniziale: "G",
      simbolo: "luna",
      sigillo: "rosa",
      saluto: "Cara Gaia,",
      messaggio:
        "Tra un viaggio, una serata techno e il rientro da Milano qui in Sicilia, finalmente ci si vede per Natale!\n\nTi auguro di goderti questi giorni a casa, continuare a girare e divertirti, e soprattutto di trovare sempre il tuo posto nel mondo e stare bene davvero. Buon Natale Gaia!",
      ps: "Niente pacchetti ingombranti quest'anno: così la valigia per il prossimo viaggio resta leggera, e in cambio ti lascio un biglietto all'altezza di una ex Miss Sorriso!",
    },
  ],
};
