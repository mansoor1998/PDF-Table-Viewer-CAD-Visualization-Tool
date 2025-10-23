import os
from PIL import Image

def save_tiff_to_image_files(upload_path: str, input_file_name: str, output_file_name: str, save_format: str):
    """
        Read each and every page from tiff file and convert it into a png image.
        A tiff file might have multiple images. The function will take all image pages from the tiff file 
    """
    output_file_names = []
    document_page_numbers = []
    with Image.open(f"{upload_path}/{input_file_name}") as image:
        for i in range(image.n_frames):
            image.seek(i)
            page = image.copy().convert("RGB")
            output_file_name = f"{output_file_name}_{i}.{save_format}"
            output_path = f"{upload_path}/{output_file_name}"
            page.save(output_path, format=save_format, optimize=True)

            output_file_names.append(output_file_name)
            document_page_numbers.append(i)

    return output_file_names, document_page_numbers