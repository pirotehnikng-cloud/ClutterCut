use serde::Serialize;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrMatch {
    pub path: String,
    pub is_document_likely: bool,
    pub hint: String,
}

#[cfg(target_os = "windows")]
pub fn detect_documents(paths: Vec<String>) -> Vec<OcrMatch> {
    use windows::core::HSTRING;
    use windows::Globalization::Language;
    use windows::Graphics::Imaging::BitmapDecoder;
    use windows::Media::Ocr::OcrEngine;
    use windows::Storage::{FileAccessMode, StorageFile};
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }

    let engine = OcrEngine::TryCreateFromUserProfileLanguages().or_else(|_| {
        let lang = Language::CreateLanguage(&HSTRING::from("en-US"))?;
        OcrEngine::TryCreateFromLanguage(&lang)
    });

    let Ok(engine) = engine else {
        return Vec::new();
    };

    let doc_keywords = [
        "паспорт",
        "договор",
        "счет",
        "счёт",
        "чек",
        "итого",
        "инн",
        "снилс",
        "огрн",
        "квитанц",
        "накладн",
        "билет",
        "бронирован",
        "полис",
        "справка",
        "passport",
        "invoice",
        "receipt",
        "total",
        "contract",
        "agreement",
        "iban",
        "swift",
        "order #",
        "ticket",
        "boarding",
        "tax",
        "payment",
    ];

    let mut results = Vec::new();

    for path in paths.into_iter().take(120) {
        let text = (|| -> windows::core::Result<String> {
            let file = StorageFile::GetFileFromPathAsync(&HSTRING::from(&path))?.get()?;
            let stream = file.OpenAsync(FileAccessMode::Read)?.get()?;
            let decoder = BitmapDecoder::CreateAsync(&stream)?.get()?;
            let bitmap = decoder.GetSoftwareBitmapAsync()?.get()?;
            let ocr_res = engine.RecognizeAsync(&bitmap)?.get()?;
            Ok(ocr_res.Text()?.to_string())
        })();

        let Ok(raw_text) = text else {
            continue;
        };

        let lower = raw_text.to_lowercase();
        let word_count = lower.split_whitespace().count();
        let digit_count = lower.chars().filter(|c| c.is_ascii_digit()).count();

        let matched_kw = doc_keywords.iter().find(|&&kw| lower.contains(kw));
        let is_doc = matched_kw.is_some() || (word_count >= 35 && digit_count >= 8);

        if is_doc {
            let hint = if let Some(kw) = matched_kw {
                format!("Похоже на документ (найдено: «{kw}»)")
            } else {
                format!("Много текста и цифр ({word_count} слов)")
            };
            results.push(OcrMatch {
                path,
                is_document_likely: true,
                hint,
            });
        }
    }

    results
}

#[cfg(not(target_os = "windows"))]
pub fn detect_documents(_paths: Vec<String>) -> Vec<OcrMatch> {
    Vec::new()
}
