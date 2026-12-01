/** Excel export that downloads the (large) spreadsheet library only when the user actually exports. */
export async function exportXlsx(rows: (string | number | null)[][], fileName: string) {
  const { downloadWorksheet } = await import("./excel");
  await downloadWorksheet(rows, fileName);
}
