// ═══════════════════════════════════════════════════════════════════════════
// Ico — pictogrammes de l'interface (refonte du 2026-12-01)
// ═══════════════════════════════════════════════════════════════════════════
// Le site affichait plus de 1 400 émojis en guise d'icônes : rendu différent
// d'un téléphone à l'autre, couleurs hors charte, aspect amateur. `Ico` donne à
// chaque pictogramme récurrent UNE icône vectorielle, toujours la même :
//
//     <Ico e="📍" /> {ville}        →  icône « lieu » alignée sur le texte
//
// La clé reste l'émoji d'origine : la correspondance se lit d'un coup d'œil
// dans le code, et un émoji absent de la table s'affiche tel quel (aucune
// information n'est jamais perdue). Les icônes sont décoratives
// (aria-hidden) : le texte qui les suit porte le sens.
import {
  Award, Ban, Banknote, Building2, CalendarDays, Camera, Car, ChartColumn, Circle, CircleCheck,
  CircleX, ClipboardList, CreditCard, Crown, Eye, EyeOff, FileText, Flag, Gem, Gift, Globe,
  Hand, Handshake, Heart, House, IdCard, Inbox, KeyRound, Landmark, Lightbulb, Lock, Mail,
  MapPin, Medal, MessageCircle, NotebookPen, Package, Paperclip, PartyPopper, PenLine, Phone,
  Plane, Receipt, RefreshCw, Rocket, ScrollText, Search, Settings, ShieldCheck, Ship, Smartphone,
  Sparkles, Star, Store, Target, Ticket, TriangleAlert, Trophy, Truck, UserRound, UserRoundCheck,
  Users, Wallet, Wrench, Zap, Megaphone, LockOpen, Tag, Pencil, CircleStop, BatteryCharging,
  Thermometer, Wind, Droplet, Armchair, Snowflake, Scale, Coins, Clock, Hourglass, Bell, Link,
  Printer, Download, Upload, Info, Map, Navigation, Building, Baby, Route, BookOpen, Briefcase,
  Mailbox, Anchor, Cookie, ShoppingCart, Plus, Square, ArrowLeftRight, Radio, Headphones, Wind as Vent,
  Folder, CircleHelp, Timer, Calculator, BadgePercent, Frown, Plug, UserSearch, Accessibility, Smile,
  Bike, Waves, Sailboat, Fish, Sprout, CloudSun, ThumbsUp, ThumbsDown, Repeat, Video, Microscope,
  SquareParking, Minus, Undo2, Image, CalendarClock, Mountain,
} from "lucide-react";

const OR = "#f59e0b";
const VERT = "#059669";
const ROUGE = "#dc2626";

// émoji → [Icône, couleur imposée (facultative), remplissage plein]
const TABLE = {
  "✅": [CircleCheck, VERT], "❌": [CircleX, ROUGE], "⚠️": [TriangleAlert, "#d97706"], "⚠": [TriangleAlert, "#d97706"],
  "🚗": [Car], "🚘": [Car], "🌍": [Globe], "🌐": [Globe], "📄": [FileText], "📦": [Package], "📍": [MapPin],
  "📋": [ClipboardList], "🔍": [Search], "🔎": [Search], "🏢": [Building2], "🔒": [Lock], "🔐": [Lock],
  "⭐": [Star, OR, true], "🌟": [Star, OR, true], "🛡️": [ShieldCheck], "🛡": [ShieldCheck], "🚢": [Ship],
  "💰": [Wallet], "📅": [CalendarDays], "🗓️": [CalendarDays], "👤": [UserRound], "📊": [ChartColumn],
  "📈": [ChartColumn], "🤝": [Handshake], "🟢": [Circle, VERT, true], "🔴": [Circle, ROUGE, true],
  "🟡": [Circle, OR, true], "💳": [CreditCard], "🏦": [Landmark], "🚚": [Truck], "📷": [Camera],
  "📸": [Camera], "📞": [Phone], "💬": [MessageCircle], "👁️": [Eye], "👁": [Eye], "🙈": [EyeOff],
  "🧑‍✈️": [UserRoundCheck], "📎": [Paperclip], "✍️": [PenLine], "🔄": [RefreshCw], "🎟️": [Ticket],
  "🏆": [Trophy], "🔑": [KeyRound], "⚙️": [Settings], "✉️": [Mail], "📧": [Mail], "🎈": [Sparkles],
  "✨": [Sparkles], "🥈": [Medal, "#64748b"], "🥇": [Medal, OR], "🥉": [Medal, "#b45309"], "🚀": [Rocket],
  "📝": [NotebookPen], "🪪": [IdCard], "📜": [ScrollText], "🔩": [Wrench], "🔧": [Wrench], "⚡": [Zap],
  "💎": [Gem], "👑": [Crown], "🏅": [Award], "🏠": [House], "🎉": [PartyPopper], "📥": [Inbox],
  "⛔": [Ban, ROUGE], "🚫": [Ban, ROUGE], "✋": [Hand], "🏁": [Flag], "🎁": [Gift], "🎯": [Target],
  "🧾": [Receipt], "💵": [Banknote], "💶": [Banknote], "💡": [Lightbulb], "👥": [Users], "✈️": [Plane],
  "🏬": [Store], "❤️": [Heart, ROUGE, true], "🤍": [Heart], "📱": [Smartphone],
  // Ajouts du lot 5 (tables de données affichées via {x.icon})
  "💸": [Banknote], "📢": [Megaphone], "📣": [Megaphone], "🔓": [LockOpen], "🏪": [Store], "👨‍✈️": [UserRoundCheck],
  "🏷️": [Tag], "🏷": [Tag], "✏️": [Pencil], "🖊️": [Pencil], "🤳": [Camera], "🛑": [CircleStop, ROUGE],
  "🔋": [BatteryCharging], "🌡️": [Thermometer], "💨": [Wind], "🛢️": [Droplet], "💺": [Armchair], "❄️": [Snowflake],
  "⚖️": [Scale], "🪙": [Coins], "⏰": [Clock], "⏱️": [Clock], "🕐": [Clock], "⏳": [Hourglass], "⌛": [Hourglass],
  "🔔": [Bell], "🔗": [Link], "🖨️": [Printer], "⬇️": [Download], "⬆️": [Upload], "ℹ️": [Info], "🗺️": [Map],
  "🧭": [Navigation], "🏛️": [Building], "🏗️": [Building], "📃": [FileText], "📑": [FileText], "🗂️": [ClipboardList],
  "🧑": [UserRound], "💼": [Briefcase], "📘": [BookOpen], "👶": [Baby], "🧑‍🤝‍🧑": [Users], "🛣️": [Route], "🛣": [Route],
  "🟠": [Circle, "#f97316", true], "🔵": [Circle, "#2563eb", true], "💛": [Circle, "#facc15", true],
  // Ajouts du 2026-12-02 (fin du chantier émojis)
  "📬": [Mailbox], "👋": [Hand], "📨": [Mail], "📩": [Mail], "✉": [Mail], "⚓": [Anchor], "🛃": [ShieldCheck],
  "🍪": [Cookie], "🛒": [ShoppingCart], "➕": [Plus], "➖": [Minus], "⬜": [Square], "⬛": [Square, "#0f1b3f", true],
  "💱": [ArrowLeftRight], "⬇": [Download], "📡": [Radio], "🎧": [Headphones], "🪂": [Vent], "📁": [Folder],
  "❓": [CircleHelp], "📭": [Inbox], "⏱": [Timer], "🪑": [Armchair], "🧮": [Calculator], "🆓": [BadgePercent],
  "😕": [Frown], "🔌": [Plug], "🕵️": [UserSearch], "🕵": [UserSearch], "©️": [ScrollText], "🚩": [Flag, ROUGE],
  "🔞": [Ban, ROUGE], "♿": [Accessibility], "😊": [Smile], "🤔": [CircleHelp], "🏍️": [Bike], "🏍": [Bike],
  "🏄": [Waves], "🚤": [Sailboat], "🛩️": [Plane], "⛵": [Sailboat], "🔫": [Target], "🤿": [Fish], "🛥️": [Ship],
  "🌊": [Waves], "🚛": [Truck], "🔰": [Sprout], "🌤️": [CloudSun], "🥳": [PartyPopper], "👍": [ThumbsUp],
  "👎": [ThumbsDown], "📆": [CalendarDays], "🗓": [CalendarDays], "🔁": [Repeat], "📹": [Video],
  "🧑‍💼": [Briefcase], "🔬": [Microscope], "🅿️": [SquareParking], "↩️": [Undo2], "🖼️": [Image], "🔜": [CalendarClock],
  "☎️": [Phone], "🏔️": [Mountain],
  "🧰": [Wrench], "🛞": [Car], "🚙": [Car], "🏎️": [Car], "📤": [Upload], "🛠️": [Wrench], "📌": [MapPin],
};


export default function Ico({ e, size = "1.1em", color, className, style, title }) {
  const entree = TABLE[e];
  if (!entree) return e ?? null;
  const [Icone, couleur, plein] = entree;
  const teinte = color || couleur;
  return (
    <Icone
      size={size}
      className={className}
      color={teinte || "currentColor"}
      fill={plein ? teinte || "currentColor" : "none"}
      aria-hidden={title ? undefined : "true"}
      aria-label={title}
      role={title ? "img" : undefined}
      style={{ display: "inline-block", verticalAlign: "-0.15em", flexShrink: 0, ...style }}
    />
  );
}
