import { mkConfig, generateCsv, download } from 'export-to-csv'
import { Download } from 'lucide-react'

import { Button } from 'src/ui/button'

const csvConfig = mkConfig({ useKeysAsHeaders: true })

interface CSVExportProps {
  data: any[]
}

const CSVExport = ({ data }: CSVExportProps) => {
  const handleDownload = () => {
    const csv = generateCsv(csvConfig)(data)
    download(csvConfig)(csv)
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="shadow-none"
      onClick={handleDownload}
    >
      <Download className="mr-2 h-4 w-4" />
      Export CSV
    </Button>
  )
}

export default CSVExport
