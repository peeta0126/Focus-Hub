import { NotesManager } from "@/components/notes/NotesManager";
import { PageHeading } from "@/components/layout/PageHeading";
import "../collection.css";
export default function NotesPage() { return <main className="page-wrap"><PageHeading title="노트">떠오른 생각과 안내문을 적어 두세요.</PageHeading><NotesManager /></main>; }
