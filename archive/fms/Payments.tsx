import { FormEvent, useMemo, useState } from "react";
import { CheckCircle2, CreditCard, Plus, ReceiptText, WalletCards } from "lucide-react";
import { AdminLayout } from "@/components/AdminLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addMockPayment, getMockPayments, getMockStudents } from "@/lib/mock-db";
import type { DemoPayment as Payment } from "@/lib/demo-data";

const formatter = new Intl.NumberFormat("uz-UZ");
const money = (value: number) => `${formatter.format(value)} so'm`;

export default function Payments() {
  const DEMO_STUDENTS = useMemo(() => getMockStudents(), []);
  const [payments, setPayments] = useState<Payment[]>(() => getMockPayments());
  const [studentId, setStudentId] = useState(String(DEMO_STUDENTS[0].edbo_id));
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Naqd");
  const [note, setNote] = useState("");

  const paymentTotals = useMemo(() => new Map(DEMO_STUDENTS.map((student) => [
    student.edbo_id,
    payments.filter((payment) => payment.studentId === student.edbo_id).reduce((total, payment) => total + payment.amount, 0),
  ])), [payments, DEMO_STUDENTS]);
  const selectedStudent = DEMO_STUDENTS.find((student) => student.edbo_id === Number(studentId));
  const selectedPaid = selectedStudent ? paymentTotals.get(selectedStudent.edbo_id) || 0 : 0;
  const selectedBalance = selectedStudent ? Math.max(0, selectedStudent.course_fee - selectedPaid) : 0;

  const addPayment = (event: FormEvent) => {
    event.preventDefault();
    const parsedAmount = Number(amount.replace(/\s/g, ""));
    if (!selectedStudent || !Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > selectedBalance) return;
    setPayments(addMockPayment({ studentId: selectedStudent.edbo_id, amount: parsedAmount, date: new Date().toISOString().slice(0, 10), method, note }));
    setAmount("");
    setNote("");
  };

  return (
    <AdminLayout>
      <div className="container mx-auto max-w-7xl px-4 py-8">
        <div className="mb-8 flex items-start justify-between gap-4">
          <div><h1 className="text-3xl font-bold">O'quvchi to'lovlari</h1><p className="mt-1 text-muted-foreground">To'lovni o'quvchining kursiga biriktiring va qoldiqni kuzating.</p></div>
          <WalletCards className="h-9 w-9 text-primary" />
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <Card>
            <CardHeader><CardTitle>To'lov kiritish</CardTitle><CardDescription>Bu demo rejimida yozuvlar brauzerda saqlanadi.</CardDescription></CardHeader>
            <CardContent>
              <form className="space-y-4" onSubmit={addPayment}>
                <div className="space-y-2"><Label>O'quvchi</Label><Select value={studentId} onValueChange={setStudentId}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{DEMO_STUDENTS.map((student) => <SelectItem key={student.edbo_id} value={String(student.edbo_id)}>{student.last_name} {student.first_name} — {student.speciality}</SelectItem>)}</SelectContent></Select></div>
                {selectedStudent && <div className="rounded-lg border bg-muted/30 p-3 text-sm space-y-1"><div>{selectedStudent.branch}</div><div>Kurs narxi: <b>{money(selectedStudent.course_fee)}</b></div><div>To'langan: <b>{money(selectedPaid)}</b></div><div className="font-semibold text-destructive">Qoldiq: {money(selectedBalance)}</div></div>}
                <div className="space-y-2"><Label htmlFor="amount">Summa</Label><Input id="amount" inputMode="numeric" placeholder="Masalan, 150000" value={amount} onChange={(event) => setAmount(event.target.value.replace(/\D/g, ""))} /></div>
                <div className="space-y-2"><Label>To'lov usuli</Label><Select value={method} onValueChange={setMethod}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="Naqd">Naqd</SelectItem><SelectItem value="Karta">Karta</SelectItem><SelectItem value="Click">Click</SelectItem><SelectItem value="Payme">Payme</SelectItem></SelectContent></Select></div>
                <div className="space-y-2"><Label htmlFor="note">Izoh</Label><Input id="note" placeholder="Ixtiyoriy izoh" value={note} onChange={(event) => setNote(event.target.value)} /></div>
                <Button className="w-full" type="submit" disabled={!amount || selectedBalance === 0}><Plus className="mr-2 h-4 w-4" />To'lovni saqlash</Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>O'quvchilar bo'yicha holat</CardTitle><CardDescription>Har bir o'quvchi uchun kurs narxi, to'lov va qoldiq.</CardDescription></CardHeader>
            <CardContent className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>O'quvchi</TableHead><TableHead>Kurs</TableHead><TableHead className="text-right">Narx</TableHead><TableHead className="text-right">To'langan</TableHead><TableHead className="text-right">Qoldiq</TableHead></TableRow></TableHeader><TableBody>{DEMO_STUDENTS.map((student) => { const paid = paymentTotals.get(student.edbo_id) || 0; const balance = Math.max(0, student.course_fee - paid); return <TableRow key={student.edbo_id}><TableCell><div className="font-medium">{student.last_name} {student.first_name}</div><div className="text-xs text-muted-foreground">{student.branch}</div></TableCell><TableCell>{student.speciality}</TableCell><TableCell className="text-right">{money(student.course_fee)}</TableCell><TableCell className="text-right text-emerald-600">{money(paid)}</TableCell><TableCell className="text-right">{balance === 0 ? <span className="inline-flex items-center gap-1 text-emerald-600"><CheckCircle2 className="h-4 w-4" />Yopilgan</span> : <span className="text-destructive">{money(balance)}</span>}</TableCell></TableRow>})}</TableBody></Table></CardContent>
          </Card>
        </div>

        <Card className="mt-6"><CardHeader><CardTitle className="flex items-center gap-2"><ReceiptText className="h-5 w-5" />To'lovlar tarixi</CardTitle></CardHeader><CardContent className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Sana</TableHead><TableHead>O'quvchi</TableHead><TableHead>Usul</TableHead><TableHead>Izoh</TableHead><TableHead className="text-right">Summa</TableHead></TableRow></TableHeader><TableBody>{payments.map((payment) => { const student = DEMO_STUDENTS.find((item) => item.edbo_id === payment.studentId); return <TableRow key={payment.id}><TableCell>{payment.date}</TableCell><TableCell>{student ? `${student.last_name} ${student.first_name}` : "O'quvchi"}</TableCell><TableCell><span className="inline-flex items-center gap-1"><CreditCard className="h-3.5 w-3.5" />{payment.method}</span></TableCell><TableCell>{payment.note || "—"}</TableCell><TableCell className="text-right font-medium">{money(payment.amount)}</TableCell></TableRow>})}</TableBody></Table></CardContent></Card>
      </div>
    </AdminLayout>
  );
}
