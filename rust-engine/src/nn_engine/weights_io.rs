use crate::nn_engine::tensor::Tensor;
use crate::nn_engine::layers::Layer;
use sha2::{Sha256, Digest};
use std::io::{Read, Write, Cursor};

const MAGIC: &[u8; 4] = b"KFWT";
const VERSION: u32 = 1;

/// Save all layer weights to a .keyflow-weights file
pub fn save_weights(layers: &[Box<dyn Layer>], path: &str) -> Result<(), String> {
    let mut buf: Vec<u8> = Vec::new();

    // Header
    buf.extend_from_slice(MAGIC);
    buf.extend_from_slice(&VERSION.to_le_bytes());

    // Count trainable layers
    let trainable: Vec<(usize, &Box<dyn Layer>)> = layers.iter()
        .enumerate()
        .filter(|(_, l)| l.param_count() > 0)
        .collect();
    buf.extend_from_slice(&(trainable.len() as u32).to_le_bytes());

    for (idx, layer) in &trainable {
        let name = format!("{}_{}", layer.name(), idx);
        let name_bytes = name.as_bytes();

        // Layer name
        buf.extend_from_slice(&(name_bytes.len() as u32).to_le_bytes());
        buf.extend_from_slice(name_bytes);

        let params = layer.params();
        buf.extend_from_slice(&(params.len() as u32).to_le_bytes());

        for param in &params {
            let shape = param.shape();
            buf.extend_from_slice(&(shape.len() as u32).to_le_bytes());
            for &dim in &shape {
                buf.extend_from_slice(&(dim as u32).to_le_bytes());
            }

            // Compress parameter data with LZ4
            let float_data: Vec<u8> = param.as_slice().iter()
                .flat_map(|f| f.to_le_bytes())
                .collect();
            let compressed = lz4_flex::compress_prepend_size(&float_data);
            buf.extend_from_slice(&(compressed.len() as u32).to_le_bytes());
            buf.extend_from_slice(&compressed);
        }
    }

    // SHA-256 checksum
    let mut hasher = Sha256::new();
    hasher.update(&buf);
    let checksum = hasher.finalize();
    buf.extend_from_slice(&checksum);

    std::fs::write(path, &buf)
        .map_err(|e| format!("Failed to write weights: {}", e))
}

/// Load weights from a .keyflow-weights file into layers
pub fn load_weights(layers: &mut [Box<dyn Layer>], path: &str) -> Result<(), String> {
    let data = std::fs::read(path)
        .map_err(|e| format!("Failed to read weights: {}", e))?;

    if data.len() < 44 { // Minimum: magic(4) + version(4) + count(4) + checksum(32)
        return Err("Weight file too small".to_string());
    }

    // Verify checksum
    let checksum_start = data.len() - 32;
    let mut hasher = Sha256::new();
    hasher.update(&data[..checksum_start]);
    let expected = hasher.finalize();
    if &data[checksum_start..] != expected.as_slice() {
        return Err("Weight file checksum mismatch — file may be corrupted".to_string());
    }

    let mut cursor = Cursor::new(&data[..checksum_start]);
    let mut buf4 = [0u8; 4];

    // Magic
    cursor.read_exact(&mut buf4).map_err(|e| e.to_string())?;
    if &buf4 != MAGIC {
        return Err("Invalid weight file magic".to_string());
    }

    // Version
    cursor.read_exact(&mut buf4).map_err(|e| e.to_string())?;
    let version = u32::from_le_bytes(buf4);
    if version != VERSION {
        return Err(format!("Unsupported weight file version: {}", version));
    }

    // Number of layers
    cursor.read_exact(&mut buf4).map_err(|e| e.to_string())?;
    let num_layers = u32::from_le_bytes(buf4) as usize;

    // Build index of trainable layers
    let trainable_indices: Vec<usize> = layers.iter()
        .enumerate()
        .filter(|(_, l)| l.param_count() > 0)
        .map(|(i, _)| i)
        .collect();

    if num_layers != trainable_indices.len() {
        return Err(format!(
            "Weight file has {} layers, but model has {} trainable layers",
            num_layers, trainable_indices.len()
        ));
    }

    for layer_idx in &trainable_indices {
        // Skip layer name
        cursor.read_exact(&mut buf4).map_err(|e| e.to_string())?;
        let name_len = u32::from_le_bytes(buf4) as usize;
        let mut name_buf = vec![0u8; name_len];
        cursor.read_exact(&mut name_buf).map_err(|e| e.to_string())?;

        // Number of params
        cursor.read_exact(&mut buf4).map_err(|e| e.to_string())?;
        let num_params = u32::from_le_bytes(buf4) as usize;

        let mut params = layers[*layer_idx].params_mut();
        if num_params != params.len() {
            return Err(format!("Param count mismatch for layer {}", layer_idx));
        }

        for param in params.iter_mut() {
            // Shape
            cursor.read_exact(&mut buf4).map_err(|e| e.to_string())?;
            let rank = u32::from_le_bytes(buf4) as usize;
            let mut shape = Vec::with_capacity(rank);
            for _ in 0..rank {
                cursor.read_exact(&mut buf4).map_err(|e| e.to_string())?;
                shape.push(u32::from_le_bytes(buf4) as usize);
            }

            // Compressed data
            cursor.read_exact(&mut buf4).map_err(|e| e.to_string())?;
            let compressed_len = u32::from_le_bytes(buf4) as usize;
            let mut compressed = vec![0u8; compressed_len];
            cursor.read_exact(&mut compressed).map_err(|e| e.to_string())?;

            let decompressed = lz4_flex::decompress_size_prepended(&compressed)
                .map_err(|e| format!("LZ4 decompression failed: {}", e))?;

            // Parse floats
            let floats: Vec<f32> = decompressed.chunks_exact(4)
                .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
                .collect();

            // Write into param tensor
            let param_slice = param.as_slice();
            if floats.len() != param_slice.len() {
                return Err(format!("Param size mismatch: file has {}, model has {}", floats.len(), param_slice.len()));
            }

            match param {
                Tensor::D1(ref mut a) => {
                    for (i, v) in floats.iter().enumerate() { a[i] = *v; }
                }
                Tensor::D2(ref mut a) => {
                    let flat = a.as_slice_mut().unwrap();
                    for (i, v) in floats.iter().enumerate() { flat[i] = *v; }
                }
                Tensor::D4(ref mut a) => {
                    let flat = a.as_slice_mut().unwrap();
                    for (i, v) in floats.iter().enumerate() { flat[i] = *v; }
                }
            }
        }
    }

    Ok(())
}
